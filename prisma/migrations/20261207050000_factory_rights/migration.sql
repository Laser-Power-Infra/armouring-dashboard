-- Factory roles: each user's rights in the Factory tab. Additive: two columns with defaults; existing rows keep their
-- role's default rights (factory_custom = false) until an admin sets them.
ALTER TABLE "users" ADD COLUMN "factory_rights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "users" ADD COLUMN "factory_custom" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD CONSTRAINT "users_factory_rights_check" CHECK ("factory_rights" <@ ARRAY['material', 'steel', 'samples', 'rules', 'drawings', 'mails']::TEXT[]);
