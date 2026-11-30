-- Card versions are made only on request (cards page or MCP generate_cards): who asked for each one.
ALTER TABLE "card_issues" ADD COLUMN "issued_by" TEXT;
