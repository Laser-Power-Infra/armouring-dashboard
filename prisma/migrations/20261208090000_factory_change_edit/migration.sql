-- A setting changed on a Factory page (e.g. the offer rules) is logged as an edit, with its old and new values.
ALTER TABLE "factory_changes" DROP CONSTRAINT IF EXISTS "factory_changes_action_check";
ALTER TABLE "factory_changes" ADD CONSTRAINT "factory_changes_action_check" CHECK ("action" IN ('add', 'remove', 'edit'));
