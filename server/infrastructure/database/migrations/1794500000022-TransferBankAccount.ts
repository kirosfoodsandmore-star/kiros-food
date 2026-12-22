import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Capture which restaurant bank account received a bank transfer (both online orders in `payments`
 * and walk-in / offline entries in `finance_entries`), storing a snapshot label for reconciliation.
 */
export class TransferBankAccount1794500000022 implements MigrationInterface {
  name = "TransferBankAccount1794500000022";

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "finance_entries" ADD COLUMN IF NOT EXISTS "bank_account_id" uuid REFERENCES "bank_accounts"("id") ON DELETE SET NULL`);
    await q.query(`ALTER TABLE "finance_entries" ADD COLUMN IF NOT EXISTS "bank_account_label" varchar(160)`);
    await q.query(`ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "bank_account_id" uuid REFERENCES "bank_accounts"("id") ON DELETE SET NULL`);
    await q.query(`ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "bank_account_label" varchar(160)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "payments" DROP COLUMN IF EXISTS "bank_account_label"`);
    await q.query(`ALTER TABLE "payments" DROP COLUMN IF EXISTS "bank_account_id"`);
    await q.query(`ALTER TABLE "finance_entries" DROP COLUMN IF EXISTS "bank_account_label"`);
    await q.query(`ALTER TABLE "finance_entries" DROP COLUMN IF EXISTS "bank_account_id"`);
  }
}
