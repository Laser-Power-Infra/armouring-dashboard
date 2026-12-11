-- The name the issuer gives a card version (user, 11-Dec-26); null = "Production Card No. n".
ALTER TABLE "card_issues" ADD COLUMN "card_name" TEXT;
