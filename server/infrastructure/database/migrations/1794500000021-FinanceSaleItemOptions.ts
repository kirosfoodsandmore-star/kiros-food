import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Store chosen menu options (size, protein, dressing, fillings…) on offline sale items so walk-in
 * and catering sales capture option-priced items accurately.
 */
export class FinanceSaleItemOptions1794500000021 implements MigrationInterface {
  name = "FinanceSaleItemOptions1794500000021";

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "finance_entry_items" ADD COLUMN IF NOT EXISTS "options" jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "finance_entry_items" DROP COLUMN IF EXISTS "options"`);
  }
}
