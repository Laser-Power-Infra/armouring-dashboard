-- AI mode of the assistant (MD only): tokens and cost of each answer, for the monthly cap and the cost per user. Additive.
ALTER TABLE "assistant_log" ADD COLUMN "input_tokens" INTEGER, ADD COLUMN "output_tokens" INTEGER, ADD COLUMN "cost_usd" DOUBLE PRECISION;
