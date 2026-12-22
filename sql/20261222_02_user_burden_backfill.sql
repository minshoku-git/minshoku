-- =====================================================================
-- 既存スケジュール（今日以降）に、現在の会社負担額から計算した従業員負担額を入れる
--
-- ・従業員負担額 = 定価 − 会社負担額（set_meal_burden）。マイナスになる場合は 0。
-- ・会社に雇用種別がない枠は NULL のままにする（GREATEST は NULL を無視して 0 を返すため CASE で分けている）。
-- ・未設定（NULL）の枠だけを埋めるので、新しい形式のCSVで登録済みの値は上書きしない。
-- ・これを流さずにアプリをデプロイすると、登録済みスケジュールは「未設定 = 定価を全額従業員負担」
--   として扱われ、従業員への請求額が上がってしまう。新しいCSVで登録し直さない限り必ず流すこと。
-- ・01（スキーマ変更）の後に実行する。
-- =====================================================================
BEGIN;

SET LOCAL search_path TO public;

UPDATE t_menu_schedule ms
SET
  user_burden_1 = COALESCE(ms.user_burden_1, CASE WHEN b.burden_1 IS NOT NULL THEN GREATEST(ms.list_price - b.burden_1, 0) END),
  user_burden_2 = COALESCE(ms.user_burden_2, CASE WHEN b.burden_2 IS NOT NULL THEN GREATEST(ms.list_price - b.burden_2, 0) END),
  user_burden_3 = COALESCE(ms.user_burden_3, CASE WHEN b.burden_3 IS NOT NULL THEN GREATEST(ms.list_price - b.burden_3, 0) END),
  user_burden_4 = COALESCE(ms.user_burden_4, CASE WHEN b.burden_4 IS NOT NULL THEN GREATEST(ms.list_price - b.burden_4, 0) END)
FROM (
  SELECT
    t_companies_id,
    max(set_meal_burden) FILTER (WHERE slot_no = 1) AS burden_1,
    max(set_meal_burden) FILTER (WHERE slot_no = 2) AS burden_2,
    max(set_meal_burden) FILTER (WHERE slot_no = 3) AS burden_3,
    max(set_meal_burden) FILTER (WHERE slot_no = 4) AS burden_4
  FROM t_companies_employment_status
  WHERE delete_flag = '0'
  GROUP BY t_companies_id
) b
WHERE ms.t_companies_id = b.t_companies_id
  AND ms.delivery_day >= (date_trunc('day', now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo');

COMMIT;
