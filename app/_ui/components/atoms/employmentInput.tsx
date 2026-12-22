import { Add, Delete } from '@mui/icons-material';
import {
  Box,
  Button,
  Grid2 as Grid,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { JSX } from 'react';
import { CheckboxElement, Control, FieldArrayWithId, TextFieldElement } from 'react-hook-form-mui';

import { EMPLOYMENT_SLOTS } from '@/app/_config/constants';
import { CompanyDetailFormValues } from '@/app/(private)/company-detail/[id]/_lib/types';

type Props = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  control: Control<any>;
  addField: () => void;
  removeField: (id: string) => void;
  fields?: FieldArrayWithId<CompanyDetailFormValues, 'employmentStatusInfo', 'id'>[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setValue: any;
};

/**
 * EmploymentInputコンポーネント
 * @param {Props} props
 * @returns {JSX.Element} JSX
 */
export const EmploymentInput = (props: Props): JSX.Element => {
  // 入力値の前後の空白削除・入力値の全角空白を半角空白に置換・連続した空白を1個の半角空白にまとめる
  const trimSpase = (value: string, index: number) => {
    props.setValue(`employmentStatusInfo.${index}.name`, value.trim().replace(/[ 　]+/g, ' '));
    return;
  };
  return (
    <>
      {/* 雇用種別情報 */}
      <Grid container>
        <Grid width={'100%'}>
          {props.fields ? (
            props.fields.length > 0 && (
              <TableContainer sx={{ mb: 1 }}>
                <Table>
                  {/* header */}
                  <TableHead>
                    <TableRow>
                      <TableCell align="center" width={'8%'} sx={{ p: 0 }}>
                        枠
                      </TableCell>
                      <TableCell align="center" width={'51%'} sx={{ p: 0 }}>
                        雇用形態名
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap', p: 0 }} width={'9%'}>
                        会社清算
                      </TableCell>
                      <TableCell
                        width={'9%'}
                        align="center"
                        sx={{
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-all',
                          overflowWrap: 'break-word',
                          fontSize: '0.8rem',
                          p: 1,
                        }}
                      >
                        {'クレジット\nカード'}
                      </TableCell>
                      <TableCell align="center" width={'9%'} sx={{ p: 0 }}>
                        PayPay
                      </TableCell>
                      <TableCell align="center" width={'9%'} sx={{ p: 0 }}>
                        メルペイ
                      </TableCell>
                      <TableCell align="center" width={'5%'} sx={{ p: 0 }}></TableCell>
                    </TableRow>
                  </TableHead>
                  {/* body */}
                  <TableBody>
                    {props.fields.map((field, index) => (
                      <TableRow key={field.id}>
                        {/* 枠番号（スケジュールCSVの user_burden_1〜4 と対応） */}
                        <TableCell align="center" sx={{ p: 0 }}>
                          {field.slot_no}
                        </TableCell>
                        {/* 雇用形態名 */}
                        <TableCell align="center">
                          <TextFieldElement
                            fullWidth
                            control={props.control}
                            name={`employmentStatusInfo.${index}.employment_status_name`}
                            size={'small'}
                            onBlur={(e) => {
                              trimSpase(e?.target?.value, index);
                            }}
                          />
                        </TableCell>
                        {/* 会社清算 */}
                        <TableCell align="center">
                          <CheckboxElement
                            control={props.control}
                            name={`employmentStatusInfo.${index}.deduction_flag`}
                            sx={{ marginLeft: '11px', marginRight: '-16px' }}
                          />
                        </TableCell>
                        {/* クレジットカード */}
                        <TableCell align="center">
                          <CheckboxElement
                            control={props.control}
                            name={`employmentStatusInfo.${index}.credit_flag`}
                            sx={{ marginLeft: '11px', marginRight: '-16px' }}
                          />
                        </TableCell>
                        {/* PayPay */}
                        <TableCell align="center">
                          <CheckboxElement
                            control={props.control}
                            name={`employmentStatusInfo.${index}.paypay_flag`}
                            sx={{ marginLeft: '11px', marginRight: '-16px' }}
                          />
                        </TableCell>
                        {/* メルペイ */}
                        <TableCell align="center">
                          <CheckboxElement
                            control={props.control}
                            name={`employmentStatusInfo.${index}.merpay_flag`}
                            sx={{ marginLeft: '11px', marginRight: '-16px' }}
                          />
                        </TableCell>
                        {/* 削除 */}
                        <TableCell align="center" sx={{ p: '2px' }}>
                          {props.fields && props.fields.length > 1 ? (
                            <IconButton onClick={() => props.removeField(field.id)} disabled={field.disabled}>
                              <Delete />
                            </IconButton>
                          ) : (
                            <Box sx={{ width: '40px' }}>
                              <Delete color="disabled" />
                            </Box>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )
          ) : (
            <></>
          )}
        </Grid>
        <Grid>
          <Box>
            <Button
              variant="outlined"
              startIcon={<Add />}
              onClick={props.addField}
              disabled={(props.fields?.length ?? 0) >= EMPLOYMENT_SLOTS.length}
            >
              <Typography>追加</Typography>
            </Button>
            <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
              ※{EMPLOYMENT_SLOTS.length}つまで登録できます。従業員負担額は、スケジュールCSVの user_burden_1〜
              {EMPLOYMENT_SLOTS.length} に枠の番号ごとに設定します。
              <br />
              ※利用者が登録されている雇用形態は削除できません。
            </Typography>
          </Box>
        </Grid>
      </Grid>
    </>
  );
};
