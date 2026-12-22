import { EMPLOYMENT_SLOTS } from '@/app/_config/constants';

/* 従業員負担額（スケジュールごと・雇用種別の枠1〜4）
------------------------------------------------------------------ */

/** スケジュールの枠ごとの従業員負担額 ※null:未設定（定価を全額従業員負担） */
export type UserBurdenColumns = {
  user_burden_1?: number | null;
  user_burden_2?: number | null;
  user_burden_3?: number | null;
  user_burden_4?: number | null;
};

/** 枠と対応する雇用種別 */
export type EmploymentSlot = {
  slot_no?: number | null;
  employment_status_name?: string;
};

/** 画面表示用の従業員負担額 */
export type UserBurdenItem = {
  /** 枠番号 */
  slot_no: number;
  /** 雇用形態名（その枠に雇用種別がない場合は「枠n」） */
  name: string;
  /** 従業員負担額 ※null:未設定（定価を全額従業員負担） */
  amount: number | null;
};

/**
 * getVacantSlot
 * 空いている一番小さい枠番号を取得する。
 * @param {number[]} usedSlots - 使用中の枠番号
 * @returns {number | undefined} 枠番号（空きがなければ undefined）
 */
export const getVacantSlot = (usedSlots: number[]): number | undefined =>
  EMPLOYMENT_SLOTS.find((slot) => !usedSlots.includes(slot));

/**
 * getUserBurdenItems
 * スケジュールの従業員負担額を、雇用形態名と組み合わせて枠の順に並べる。
 * 雇用種別がなく金額も未設定の枠は含めない。
 * @param {UserBurdenColumns} schedule - スケジュールの従業員負担額
 * @param {EmploymentSlot[]} employments - 会社の有効な雇用種別
 * @returns {UserBurdenItem[]} 枠ごとの従業員負担額
 */
export const getUserBurdenItems = (schedule: UserBurdenColumns, employments: EmploymentSlot[]): UserBurdenItem[] =>
  EMPLOYMENT_SLOTS.flatMap((slot) => {
    const employment = employments.find((e) => e.slot_no === slot);
    const amount = schedule[`user_burden_${slot}`] ?? null;
    if (!employment && amount === null) return [];
    return [{ slot_no: slot, name: employment?.employment_status_name || `枠${slot}`, amount }];
  });

/**
 * formatUserBurden
 * 従業員負担額を表示用の文字列にする。
 * @param {UserBurdenItem} item - 枠ごとの従業員負担額
 * @returns {string} 例：「社員：500円」「社員：定価（未設定）」
 */
export const formatUserBurden = (item: UserBurdenItem): string =>
  `${item.name}：${item.amount === null ? '定価（未設定）' : `${item.amount.toLocaleString()}円`}`;
