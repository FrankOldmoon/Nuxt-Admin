CREATE TABLE "crud_mutation_receipts" (
	"operation_key" varchar(64) PRIMARY KEY NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"record_id" jsonb,
	"affected" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "crud_mutation_receipts_created_idx" ON "crud_mutation_receipts" USING btree ("created_at");