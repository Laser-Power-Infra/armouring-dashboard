-- Each card version keeps the rule tables, men per shift and source read times it was built with, so it shows exactly as made.
ALTER TABLE "card_issues" ADD COLUMN "frozen" JSONB;
