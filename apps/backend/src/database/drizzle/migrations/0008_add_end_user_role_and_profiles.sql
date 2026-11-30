ALTER TYPE "public"."user_role" ADD VALUE IF NOT EXISTS 'END_USER' BEFORE 'SUPPORT_AGENT';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "password" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_users_phone" ON "users" USING btree ("phone");--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "assurance" varchar(16) DEFAULT 'standard' NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "end_user_profiles" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "end_user_profiles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" bigint NOT NULL,
	"subscriber_id" varchar(128) NOT NULL,
	"tenant_id" varchar(128),
	"customer_number" varchar(100),
	"pppoe_username" varchar(128),
	"alternate_phone" varchar(20),
	"address" text,
	"pop_area" varchar(255),
	"latitude" varchar(32),
	"longitude" varchar(32),
	"plan_name" varchar(255),
	"plan_expiry" timestamp with time zone,
	"account_status" varchar(64),
	"billing_type" varchar(64),
	"reseller_id" varchar(128),
	"reseller_name" varchar(255),
	"nas_name" varchar(255),
	"static_ip" varchar(64),
	"mac_binding" varchar(64),
	"kyc_status" varchar(64),
	"masked_aadhaar" varchar(32),
	"masked_pan" varchar(32),
	"subscriber_created_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "end_user_profiles_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "end_user_profiles_subscriber_id_unique" UNIQUE("subscriber_id")
);--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "end_user_profiles" ADD CONSTRAINT "end_user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
