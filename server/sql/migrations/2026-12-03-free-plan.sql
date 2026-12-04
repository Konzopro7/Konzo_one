ALTER TABLE agencies DROP CONSTRAINT IF EXISTS agencies_plan_tier_check;
ALTER TABLE agencies ADD CONSTRAINT agencies_plan_tier_check
  CHECK (plan_tier IN ('free', 'pro', 'premium'));
