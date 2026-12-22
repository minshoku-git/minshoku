import { Add, Delete } from '@mui/icons-material';
import { Box, Button, Grid2 as Grid, IconButton, Typography } from '@mui/material';
import { JSX } from 'react';
import { Control, FieldArrayWithId, TextFieldElement } from 'react-hook-form-mui';

import { CompanyDetailFormValues } from '@/app/(private)/company-detail/[id]/_lib/types';

type Props = {
  name: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  control: Control<any>;
  addField: () => void;
  removeField: (index: string) => void;
  fields?: FieldArrayWithId<CompanyDetailFormValues>[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setValue: any;
  prefix?: string;
  /** 追加ボタンの下に表示する注記 */
  note?: string;
};

/**
 * DepartmentInputコンポーネント
 * @param {Props} props
 * @returns {JSX.Element} JSX
 */
export const DepartmentInput = (props: Props): JSX.Element => {
  // 入力値の前後の空白削除・入力値の全角空白を半角空白に置換・連続した空白を1個の半角空白にまとめる
  const trimSpase = (value: string, index: number) => {
    props.setValue(`${props.name}.${index}.name`, value.trim().replace(/[ 　]+/g, ' '));
    return;
  };
  return (
    <Grid container>
      {props.fields && props.fields.length > 0 ? (
        props.fields.map((field, index) => (
          <Grid key={field.id}>
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'flex-start',
                width: '640px',
                mb: 1,
              }}
            >
              {props.prefix && (
                <Box
                  sx={{
                    height: '40px',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <Typography sx={{ mr: 1 }}>{props.prefix}</Typography>
                </Box>
              )}
              <TextFieldElement
                control={props.control}
                name={`${props.name}.${index}.name`}
                slotProps={{ htmlInput: { maxLength: 256 } }}
                size="small"
                color={'primary'}
                onBlur={(e) => {
                  trimSpase(e?.target?.value, index);
                }}
                fullWidth
              />

              {props.fields && props.fields.length > 1 ? (
                <IconButton
                  disabled={field.disabled}
                  onClick={() => {
                    props.removeField(field.id);
                  }}
                >
                  <Delete />
                </IconButton>
              ) : (
                <IconButton disabled>
                  <Delete />
                </IconButton>
              )}
            </Box>
          </Grid>
        ))
      ) : (
        <></>
      )}
      <Grid>
        <Box>
          <Button variant="outlined" startIcon={<Add />} onClick={props.addField}>
            <Typography>追加</Typography>
          </Button>
          {props.note && (
            <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
              {props.note}
            </Typography>
          )}
        </Box>
      </Grid>
    </Grid>
  );
};
