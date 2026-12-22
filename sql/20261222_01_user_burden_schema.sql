-- =====================================================================
-- 従業員負担額（スケジュールごと・雇用種別4枠）対応のスキーマ変更
--
-- ・列の追加のみで、既存のアプリ（変更前のコード）はそのまま動く。
--   本番へ反映するときは「このSQL → 02（既存スケジュールの移行） → アプリのデプロイ」の順に行うこと。
-- ・複数回実行しても結果は変わらない（枠番号は未設定の行にだけ振る）。
-- ・スキーマは public 前提（SUPABASE_DB_SCHEMA=public）。
-- =====================================================================
BEGIN;

SET LOCAL search_path TO public;

/* 1. 雇用種別に枠番号（1〜4）を追加
--------------------------------------------------------------------- */
ALTER TABLE t_companies_employment_status ADD COLUMN IF NOT EXISTS slot_no smallint;

COMMENT ON COLUMN t_companies_employment_status.slot_no IS
  '枠番号(1〜4)。t_menu_schedule.user_burden_1〜4 と対応する。会社内の有効な行同士で重複不可';

-- 既存の有効な雇用種別に、会社ごとにID順で枠番号を振る
UPDATE t_companies_employment_status e
SET slot_no = x.rn
FROM (
  SELECT id, row_number() OVER (PARTITION BY t_companies_id ORDER BY id) AS rn
  FROM t_companies_employment_status
  WHERE delete_flag = '0'
) x
WHERE e.id = x.id
  AND e.slot_no IS NULL
  AND x.rn <= 4
  AND NOT EXISTS (
    -- 既に枠番号が振られている会社は対象外（再実行時に採番がずれないようにする）
    SELECT 1 FROM t_companies_employment_status s
    WHERE s.t_companies_id = e.t_companies_id AND s.slot_no IS NOT NULL
  );

ALTER TABLE t_companies_employment_status DROP CONSTRAINT IF EXISTS ck_employment_status_slot_no;
ALTER TABLE t_companies_employment_status
  ADD CONSTRAINT ck_employment_status_slot_no CHECK (slot_no BETWEEN 1 AND 4);

CREATE UNIQUE INDEX IF NOT EXISTS uq_employment_status_company_slot
  ON t_companies_employment_status (t_companies_id, slot_no)
  WHERE delete_flag = '0';

/* 2. スケジュールに枠ごとの従業員負担額を追加（NULL = 未設定 = 定価を全額従業員負担）
--------------------------------------------------------------------- */
ALTER TABLE t_menu_schedule ADD COLUMN IF NOT EXISTS user_burden_1 bigint;
ALTER TABLE t_menu_schedule ADD COLUMN IF NOT EXISTS user_burden_2 bigint;
ALTER TABLE t_menu_schedule ADD COLUMN IF NOT EXISTS user_burden_3 bigint;
ALTER TABLE t_menu_schedule ADD COLUMN IF NOT EXISTS user_burden_4 bigint;

COMMENT ON COLUMN t_menu_schedule.user_burden_1 IS '従業員負担額(1食・雇用種別の枠1)。NULLは定価を全額従業員負担';
COMMENT ON COLUMN t_menu_schedule.user_burden_2 IS '従業員負担額(1食・雇用種別の枠2)。NULLは定価を全額従業員負担';
COMMENT ON COLUMN t_menu_schedule.user_burden_3 IS '従業員負担額(1食・雇用種別の枠3)。NULLは定価を全額従業員負担';
COMMENT ON COLUMN t_menu_schedule.user_burden_4 IS '従業員負担額(1食・雇用種別の枠4)。NULLは定価を全額従業員負担';

ALTER TABLE t_menu_schedule DROP CONSTRAINT IF EXISTS ck_menu_schedule_user_burden;
ALTER TABLE t_menu_schedule
  ADD CONSTRAINT ck_menu_schedule_user_burden CHECK (
    user_burden_1 >= 0 AND user_burden_2 >= 0 AND user_burden_3 >= 0 AND user_burden_4 >= 0
  );

/* 3. スケジュール一覧のビューに列を追加
   ※ security_invoker=on を必ず付ける（省略すると外れ、RLSが効かなくなる）
--------------------------------------------------------------------- */
CREATE OR REPLACE VIEW v_menu_schedule_public WITH (security_invoker = on) AS
SELECT
  ms.id,
  ms.delivery_day,
  c.company_name,
  c.branch_name,
  s.shop_name,
  s.shop_name_kana,
  ms.menu_name,
  ms.stock_count,
  ms.cancel_flag,
  ms.t_companies_id,
  ms.list_price,
  ms.user_burden_1,
  ms.user_burden_2,
  ms.user_burden_3,
  ms.user_burden_4
FROM t_menu_schedule ms
LEFT JOIN t_companies c ON ms.t_companies_id = c.id
LEFT JOIN t_shops s ON ms.t_shops_id = s.id;

COMMIT;
