import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Whether the storefront shows branches to customers: the branch picker, the branch name and open/closed status in the
 * header and on the home page, the branch list in the footer, and the "Find a branch" buttons. When it is off, every
 * customer is served from the default branch (Settings → "Branch shown to new visitors"). The admin switches it in
 * Settings. It starts OFF for every restaurant, including the ones that already exist, so branches are hidden until the
 * owner turns them back on.
 */
export class ShowBranches1794500000019 implements MigrationInterface {
  name = "ShowBranches1794500000019";

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "organizations" ADD COLUMN "show_branches" boolean NOT NULL DEFAULT false`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "organizations" DROP COLUMN "show_branches"`);
  }
}
