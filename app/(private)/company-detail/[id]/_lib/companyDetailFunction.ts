import { PostgrestSingleResponse } from '@supabase/supabase-js';

import { encrypt } from '@/app/_lib/encryption/crypto';
import { createClient, createPgClient } from '@/app/_lib/supabase/server';
import { t_companies, t_companies_department, t_companies_employment_status } from '@/app/_lib/supabase/tableTypes';
import { rollbackWithLog } from '@/app/_lib/supabase/transaction';
import { getNow, getTimeString, getTodayXHour } from '@/app/_lib/utils/getDateTime';
import { getVacantSlot } from '@/app/_lib/utils/userBurden';
import { checkTempId, convertTimeToDate, getPostgreSqlItems } from '@/app/_lib/utils/utils';
import { DeletionStatus, SelectType, UsageStatus } from '@/app/_types/enum';
import { ApiRequest, ApiResponse, DepartmentData, EmploymentData } from '@/app/_types/types';
import { CustomError } from '@/app/errors/customError';
import { ErrorCodes } from '@/app/errors/ErrorCodes';

import { CompanyDetailFormValues, CompanyDetailInitValues, CompanyDetailResult, CompanyDetailToken } from './types';

export type usageData = {
  id: number;
  usage: boolean;
  error: boolean;
};

/**
 * _searchComponyDetail
 * IDに一致する会社情報を取得する。
 *
 * @param {ApiRequest<CompanyDetailInitValues>} values - 検索条件
 * @returns {Promise<ApiResponse<CompanyDetailResult>>} 検索結果
 */
export const searchCompanyDetail = async (
  values: ApiRequest<CompanyDetailInitValues>
): Promise<ApiResponse<CompanyDetailResult>> => {
  const supabase = await createClient();
  const id = values.request.id;

  try {
    /* 0.暗号化
    ------------------------------------------------------------------ */
    const tokenTarget: CompanyDetailToken = { t_companies_id: id };
    const token: string = encrypt(JSON.stringify(tokenTarget));
    const url = process.env.APP_URL_DEV + '/login/' + token;

    /* 1.会社情報取得
    ------------------------------------------------------------------ */
    const query = supabase.from('t_companies').select('*').eq('id', id).single();
    const { data, error } = (await query) as PostgrestSingleResponse<t_companies>;

    if (error || !data) {
      console.error(error);
      throw new CustomError(
        ErrorCodes.DB_QUERY_FAILED.code,
        '会社情報の取得' + ErrorCodes.DB_QUERY_FAILED.message,
        ErrorCodes.DB_QUERY_FAILED.status
      );
    }

    // 2-1.部署情報取得
    const queryDep = supabase
      .from('t_companies_department')
      .select('*')
      .eq('t_companies_id', id)
      .eq('delete_flag', DeletionStatus.ACTIVE)
      .order('id', { ascending: true });
    const { data: dataDep, error: errorDep } = (await queryDep) as PostgrestSingleResponse<t_companies_department[]>;

    if (errorDep) {
      console.error(errorDep);
      throw new CustomError(
        ErrorCodes.DB_QUERY_FAILED.code,
        '部署情報の取得' + ErrorCodes.DB_QUERY_FAILED.message,
        ErrorCodes.DB_QUERY_FAILED.status
      );
    }

    // 2-2.部署情報 使用状況取得
    const departmentIds = dataDep.map((m) => m.id!);
    const usageDepartment: usageData[] = await Promise.all(
      departmentIds.map(async (departmentId) => {
        const { data, error } = await supabase
          .from('t_user')
          .select('id')
          .eq('t_companies_department_id', departmentId)
          .limit(1);

        if (error) {
          console.error(`Error checking department ${departmentId}:`, error);
          return {
            id: departmentId,
            usage: false,
            error: true,
          };
        }
        return {
          id: departmentId,
          usage: data.length > 0,
          error: false,
        };
      })
    );

    if (usageDepartment.find((f) => f.error)) {
      throw new CustomError(
        ErrorCodes.DB_QUERY_FAILED.code,
        '部署情報(利用状況)の取得' + ErrorCodes.DB_QUERY_FAILED.message,
        ErrorCodes.DB_QUERY_FAILED.status
      );
    }

    // 3-1.雇用種別情報取得
    const queryEmp = supabase
      .from('t_companies_employment_status')
      .select('*')
      .eq('t_companies_id', id)
      .eq('delete_flag', DeletionStatus.ACTIVE)
      .order('slot_no', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });
    const { data: dataEmp, error: errorEmp } = (await queryEmp) as PostgrestSingleResponse<
      t_companies_employment_status[]
    >;

    if (errorEmp) {
      console.error(errorEmp);
      throw new CustomError(
        ErrorCodes.DB_QUERY_FAILED.code,
        '雇用種別情報の取得' + ErrorCodes.DB_QUERY_FAILED.message,
        ErrorCodes.DB_QUERY_FAILED.status
      );
    }

    // 3-2.雇用種別情報 使用状況取得
    const employmentId = dataEmp.map((m) => m.id!);
    const usageEmployment: usageData[] = await Promise.all(
      employmentId.map(async (employmentStatusId) => {
        const { data, error } = await supabase
          .from('t_user')
          .select('id')
          .eq('t_companies_employment_status_id', employmentStatusId)
          .limit(1);

        if (error) {
          console.error(`Error checking employment ${employmentStatusId}:`, error);
          return {
            id: employmentStatusId,
            usage: false,
            error: true,
          };
        }
        return {
          id: employmentStatusId,
          usage: data.length > 0,
          error: false,
        };
      })
    );

    if (usageEmployment.find((f) => f.error)) {
      throw new CustomError(
        ErrorCodes.DB_QUERY_FAILED.code,
        '雇用種別情報(利用状況)の取得' + ErrorCodes.DB_QUERY_FAILED.message,
        ErrorCodes.DB_QUERY_FAILED.status
      );
    }

    // Response set
    const depInit: DepartmentData[] = dataDep
      ? dataDep.map((m) => {
          return {
            id: m.id!.toString(),
            name: m.department_name ?? '',
            disabled: usageDepartment.find((d) => d.id === m.id && d.usage) ? true : false,
            delete_flag: false,
          };
        })
      : [];

    // 枠番号が未設定の行には、空いている枠を小さい順に割り当てて表示する（保存時に確定する）
    const usedSlots: number[] = dataEmp.flatMap((m) => (m.slot_no ? [m.slot_no] : []));
    const empInit: EmploymentData[] | null = dataEmp
      ? dataEmp.map((m) => {
          const slotNo = m.slot_no ?? getVacantSlot(usedSlots) ?? 0;
          if (!m.slot_no) usedSlots.push(slotNo);
          return {
            id: m.id!.toString(),
            t_companies_id: m.t_companies_id,
            employment_status_name: m.employment_status_name ?? '',
            disabled: usageEmployment.find((d) => d.id === m.id && d.usage) ? true : false,
            deduction_flag: m.deduction_flag === SelectType.UNSELECTED ? false : true,
            credit_flag: m.credit_flag === SelectType.UNSELECTED ? false : true,
            // 未設定（NULL）は「利用しない」として扱う（チェックありで表示すると、更新時に意図せず有効になるため）
            paypay_flag: m.paypay_flag === SelectType.SELECTED,
            merpay_flag: m.merpay_flag === SelectType.SELECTED,
            slot_no: slotNo,
            delete_flag: false,
          };
        })
      : [];

    const domainInit: DepartmentData[] = data.domain
      ? data.domain.map((m, index) => {
          return {
            id: index.toString(),
            name: m ?? '',
            disabled: false,
            delete_flag: false,
          };
        })
      : [];

    const defalutDate = getTodayXHour();

    const res: CompanyDetailResult = {
      url: url,
      id: data.id?.toString(),
      company_name: data.company_name ?? '',
      branch_name: data.branch_name ?? '',
      postal_code_prefix: data.postal_code ? data.postal_code.slice(0, 3) : '',
      postal_code_suffix: data.postal_code ? data.postal_code.slice(3, 7) : '',
      address: data.address ?? '',
      area_block_number: data.area_block_number ?? '',
      building_name: data.building_name ?? '',
      restaurant_name: data.restaurant_name ?? '',
      email: data.email ?? '',
      memo: data.memo ?? '',
      location: data.location ?? '',
      offer_time_from: data.offer_time_from ? convertTimeToDate(data.offer_time_from) : defalutDate,
      offer_time_to: data.offer_time_to ? convertTimeToDate(data.offer_time_to) : defalutDate,
      order_period_day: data.order_period_day?.toString() ?? '',
      order_period_time: data.order_period_time ? convertTimeToDate(data.order_period_time) : defalutDate,
      cancel_period_day: data.cancel_period_day?.toString() ?? '',
      cancel_period_time: data.cancel_period_time ? convertTimeToDate(data.cancel_period_time) : defalutDate,
      optional_item_title_1: data.optional_item_title_1 ?? '',
      optional_item_title_2: data.optional_item_title_2 ?? '',
      optional_item_notes_1: data.optional_item_notes_1 ?? '',
      optional_item_notes_2: data.optional_item_notes_2 ?? '',
      departmentInfo: depInit,
      employmentStatusInfo: empInit,
      domain: domainInit ?? [],
      usage_status: data.usage_status === UsageStatus.AVAILABLE ? UsageStatus.AVAILABLE : UsageStatus.DEACTIVATION,
    };

    return { success: true, data: res };
  } catch (e: unknown) {
    console.error(e);
    if (e instanceof CustomError) {
      return {
        success: false,
        error: e,
      };
    }
    return {
      success: false,
      error: ErrorCodes.INTERNAL_SERVER_ERROR,
    };
  }
};

/**
 * insert_companyDetail
 * Transaction専用・会社情報をINSERTする。
 * @param {ApiRequest<CompanyDetailFormValues>} values 入力内容
 * @returns {Promise<ApiResponse<number>>} 会社ID
 */
export const insertComponyDetail = async (
  values: ApiRequest<CompanyDetailFormValues>
): Promise<ApiResponse<number>> => {
  const req = values.request;

  // connection Start
  const client = await createPgClient();

  try {
    // Transaction Start
    await client.query('BEGIN');

    /* Insert - t_companies
  　------------------------------------------------------------------ */
    const insertValues: Omit<t_companies, 'id' | 'created_at' | 'updated_at'> = {
      company_name: req.company_name,
      branch_name: req.branch_name,
      postal_code: req.postal_code_prefix + req.postal_code_suffix,
      address: req.address,
      area_block_number: req.area_block_number,
      building_name: req.building_name,
      restaurant_name: req.restaurant_name,
      location: req.location,
      email: req.email,
      memo: req.memo,
      domain: req.domain.map((m) => m.name),
      optional_item_title_1: req.optional_item_title_1,
      optional_item_title_2: req.optional_item_title_2,
      optional_item_notes_1: req.optional_item_notes_1,
      optional_item_notes_2: req.optional_item_notes_2,
      url_key: '', // TODO: 仕様確定待ち
      offer_time_from: getTimeString(req.offer_time_from!),
      offer_time_to: getTimeString(req.offer_time_to!),
      order_period_day: Number(req.order_period_day),
      order_period_time: getTimeString(req.order_period_time!),
      cancel_period_day: Number(req.cancel_period_day),
      cancel_period_time: getTimeString(req.cancel_period_time!),
      usage_status: req.usage_status,
    };
    const { columns, placeholders, values } = getPostgreSqlItems(insertValues);
    const insertCompanyText = `INSERT INTO t_companies (${columns.join(',')}) VALUES (${placeholders}) RETURNING id;`;

    // Insert
    const result = await client.query(insertCompanyText, values);
    const newCompanyId = result.rows[0]?.id;

    /* Insert - t_companies_department
  　------------------------------------------------------------------ */
    if (req.departmentInfo.length > 0) {
      for (const item of req.departmentInfo) {
        // InsertData setting
        const insertValuesDep: Omit<t_companies_department, 'id' | 'created_at' | 'updated_at'> = {
          t_companies_id: newCompanyId,
          department_name: item.name,
          delete_flag: DeletionStatus.ACTIVE,
        };
        const {
          columns: columnsDep,
          placeholders: placeholdersDep,
          values: valuesDep,
        } = getPostgreSqlItems(insertValuesDep);
        const insertDepartmentText = `INSERT INTO t_companies_department (${columnsDep.join(',')}) VALUES (${placeholdersDep});`;

        // Insert
        await client.query(insertDepartmentText, valuesDep);
      }
    }

    /* Insert - t_companies_employment_status
  　------------------------------------------------------------------ */
    if (req.employmentStatusInfo.length > 0) {
      for (const item of req.employmentStatusInfo) {
        // InsertData setting
        const insertValuesEmp: Omit<t_companies_employment_status, 'id' | 'created_at' | 'updated_at'> = {
          t_companies_id: newCompanyId,
          employment_status_name: item.employment_status_name,
          delete_flag: DeletionStatus.ACTIVE,
          deduction_flag: item.deduction_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
          credit_flag: item.credit_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
          paypay_flag: item.paypay_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
          merpay_flag: item.merpay_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
          slot_no: item.slot_no,
        };

        const {
          columns: columnsEmp,
          placeholders: placeholdersEmp,
          values: valuesEmp,
        } = getPostgreSqlItems(insertValuesEmp);
        const insertEmploymentStatusText = `INSERT INTO t_companies_employment_status (${columnsEmp.join(',')}) VALUES (${placeholdersEmp});`;

        // Insert
        await client.query(insertEmploymentStatusText, valuesEmp);
      }
    }
    /* --------------------------------------------------------------- */
    // Commit
    await client.query('COMMIT');
    console.log('Transaction completed, new company ID:', newCompanyId);

    // Response setting
    return { success: true, data: newCompanyId };
  } catch (e: unknown) {
    console.error('Transaction failed:', e);
    // Rollback
    await rollbackWithLog(client);

    if (e instanceof CustomError) {
      return {
        success: false,
        error: e,
      };
    }
    return {
      success: false,
      error: ErrorCodes.INTERNAL_SERVER_ERROR,
    };
  } finally {
    // Transaction End
    await client.end();
  }
};

/**
 * update_companyDetail
 * Transaction専用・会社情報をUPDATEする。
 * @param {ApiRequest<CompanyDetailFormValues>} values - 入力内容
 * @returns {Promise<ApiResponse<number>>} 会社ID
 */
export const updateComponyDetail = async (
  values: ApiRequest<CompanyDetailFormValues>
): Promise<ApiResponse<number>> => {
  const req = values.request;
  const timestamp = getNow();

  // connection Start
  const client = await createPgClient();

  try {
    // Transaction Start
    await client.query('BEGIN');

    /* Update - t_companies
  　------------------------------------------------------------------ */
    const updateValues: Omit<t_companies, 'id' | 'url_key' | 'created_at'> = {
      company_name: req.company_name,
      branch_name: req.branch_name,
      restaurant_name: req.restaurant_name,
      postal_code: req.postal_code_prefix + req.postal_code_suffix,
      address: req.address,
      area_block_number: req.area_block_number,
      building_name: req.building_name,
      location: req.location,
      email: req.email,
      usage_status: req.usage_status,
      memo: req.memo,
      domain: req.domain.map((m) => m.name),
      optional_item_title_1: req.optional_item_title_1,
      optional_item_title_2: req.optional_item_title_2,
      optional_item_notes_1: req.optional_item_notes_1,
      optional_item_notes_2: req.optional_item_notes_2,
      offer_time_from: getTimeString(req.offer_time_from!),
      offer_time_to: getTimeString(req.offer_time_to!),
      order_period_day: Number(req.order_period_day),
      order_period_time: getTimeString(req.order_period_time!),
      cancel_period_day: Number(req.cancel_period_day),
      cancel_period_time: getTimeString(req.cancel_period_time!),
      updated_at: timestamp,
    };
    const { columns, values } = getPostgreSqlItems(updateValues);
    const updateCompanyText = `UPDATE t_companies SET ${columns.map((col, index) => `${col} = $${index + 1}`).join(', ')} WHERE id = ${req.id} RETURNING id;`;

    // Update
    const result = await client.query(updateCompanyText, values);
    if (result.rowCount === 0) {
      throw new CustomError(
        ErrorCodes.DB_QUERY_FAILED.code,
        '会社情報の更新' + ErrorCodes.DB_QUERY_FAILED.message,
        ErrorCodes.DB_QUERY_FAILED.status
      );
    }

    const updatedId = result.rows[0]?.id;

    /* Dalete/Update/Insert - t_companies_department
  　------------------------------------------------------------------ */
    if (req.departmentInfo.length > 0) {
      const deleteList = req.departmentInfo.filter((f) => !checkTempId(f.id) && f.delete_flag) ?? null;
      const updateList = req.departmentInfo.filter((f) => !checkTempId(f.id) && !f.delete_flag) ?? null;
      const insertList = req.departmentInfo.filter((f) => checkTempId(f.id) && !f.delete_flag) ?? null;

      console.log('deleteList', deleteList);
      console.log('updateList', updateList);
      console.log('insertList', insertList);

      if (deleteList) {
        for (const item of deleteList) {
          const deleteCompanyText = `UPDATE t_companies_department SET delete_flag = 1, updated_at = $1 WHERE id = $2;`;
          const res = await client.query(deleteCompanyText, [timestamp, item.id]);
          if (res.rowCount === 0) {
            throw new CustomError(
              ErrorCodes.DB_QUERY_FAILED.code,
              '会社部署情報の削除' + ErrorCodes.DB_QUERY_FAILED.message,
              ErrorCodes.DB_QUERY_FAILED.status
            );
          }
        }
      }

      if (updateList) {
        for (const item of updateList) {
          const updateCompanyText = `UPDATE t_companies_department SET department_name = $1, updated_at = $2 WHERE id = $3;`;
          const res = await client.query(updateCompanyText, [item.name, timestamp, item.id]);
          if (res.rowCount === 0) {
            throw new CustomError(
              ErrorCodes.DB_QUERY_FAILED.code,
              '会社部署情報の更新' + ErrorCodes.DB_QUERY_FAILED.message,
              ErrorCodes.DB_QUERY_FAILED.status
            );
          }
        }
      }

      if (insertList) {
        for (const item of insertList) {
          const insertValuesDep: Omit<t_companies_department, 'id' | 'created_at' | 'updated_at'> = {
            t_companies_id: updatedId,
            department_name: item.name,
            delete_flag: DeletionStatus.ACTIVE,
          };
          const {
            columns: columnsDep,
            placeholders: placeholdersDep,
            values: valuesDep,
          } = getPostgreSqlItems(insertValuesDep);
          const insertDepartmentText = `INSERT INTO t_companies_department (${columnsDep.join(',')}) VALUES (${placeholdersDep});`;

          // Insert
          const res = await client.query(insertDepartmentText, valuesDep);
          if (res.rowCount === 0) {
            throw new CustomError(
              ErrorCodes.DB_QUERY_FAILED.code,
              '会社部署情報の新規登録' + ErrorCodes.DB_QUERY_FAILED.message,
              ErrorCodes.DB_QUERY_FAILED.status
            );
          }
        }
      }
    }

    /* Dalete/Update/Insert - t_companies_employment_status
  　------------------------------------------------------------------ */
    if (req.employmentStatusInfo.length > 0) {
      const deleteList = req.employmentStatusInfo.filter((f) => !checkTempId(f.id) && f.delete_flag) ?? null;
      const updateList = req.employmentStatusInfo.filter((f) => !checkTempId(f.id) && !f.delete_flag) ?? null;
      const insertList = req.employmentStatusInfo.filter((f) => checkTempId(f.id) && !f.delete_flag) ?? null;

      if (deleteList) {
        for (const item of deleteList) {
          const deleteCompanyText = `UPDATE t_companies_employment_status SET delete_flag = 1, updated_at = $1 WHERE id = $2;`;
          const res = await client.query(deleteCompanyText, [timestamp, item.id]);
          // const ress = await client.query({text:deleteCompanyText, values:[timestamp, item.id]});
          if (res.rowCount === 0) {
            throw new CustomError(
              ErrorCodes.DB_QUERY_FAILED.code,
              '会社雇用形態情報の削除' + ErrorCodes.DB_QUERY_FAILED.message,
              ErrorCodes.DB_QUERY_FAILED.status
            );
          }
        }
      }
      if (updateList) {
        for (const item of updateList) {
          const updateCompanyText = `
            UPDATE
              t_companies_employment_status
            SET
              employment_status_name = $1,
              deduction_flag = $2,
              credit_flag = $3,
              paypay_flag = $4,
              merpay_flag = $5,
              slot_no = $6,
              updated_at = $7
            WHERE
              id = $8;`;
          const res = await client.query(updateCompanyText, [
            item.employment_status_name,
            item.deduction_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            item.credit_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            item.paypay_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            item.merpay_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            item.slot_no,
            timestamp,
            item.id,
          ]);
          if (res.rowCount === 0) {
            throw new CustomError(
              ErrorCodes.DB_QUERY_FAILED.code,
              '会社雇用形態情報の新規登録' + ErrorCodes.DB_QUERY_FAILED.message,
              ErrorCodes.DB_QUERY_FAILED.status
            );
          }
        }
      }
      if (insertList) {
        for (const item of insertList) {
          const insertValuesEmp: Omit<t_companies_employment_status, 'id' | 'created_at' | 'updated_at'> = {
            t_companies_id: updatedId,
            employment_status_name: item.employment_status_name,
            delete_flag: DeletionStatus.ACTIVE,
            deduction_flag: item.deduction_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            credit_flag: item.credit_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            paypay_flag: item.paypay_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            merpay_flag: item.merpay_flag ? SelectType.SELECTED : SelectType.UNSELECTED,
            slot_no: item.slot_no,
          };
          const {
            columns: columnsEmp,
            placeholders: placeholdersEmp,
            values: valuesEmp,
          } = getPostgreSqlItems(insertValuesEmp);
          const insertEmploymentStatusText = `INSERT INTO t_companies_employment_status (${columnsEmp.join(',')}) VALUES (${placeholdersEmp});`;

          // Insert
          const res = await client.query(insertEmploymentStatusText, valuesEmp);
          if (res.rowCount === 0) {
            throw new CustomError(
              ErrorCodes.DB_QUERY_FAILED.code,
              '会社雇用形態情報の新規登録' + ErrorCodes.DB_QUERY_FAILED.message,
              ErrorCodes.DB_QUERY_FAILED.status
            );
          }
        }
      }
    }
    /* --------------------------------------------------------------- */
    // Commit
    await client.query('COMMIT');
    console.log('Transaction completed, update company ID:', updatedId);

    // Response setting
    return { success: true, data: updatedId };
  } catch (e: unknown) {
    console.error('Transaction failed:', e);
    // Rollback
    await rollbackWithLog(client);

    if (e instanceof CustomError) {
      return {
        success: false,
        error: e,
      };
    }
    return {
      success: false,
      error: ErrorCodes.INTERNAL_SERVER_ERROR,
    };
  } finally {
    // Transaction End
    await client.end();
  }
};
