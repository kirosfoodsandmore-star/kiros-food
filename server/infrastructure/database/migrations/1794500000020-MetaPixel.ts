import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Optional per-restaurant Meta Pixel (Facebook Pixel) ID, configured in Settings → Brand & storefront.
 * When set, the customer storefront loads the Meta Pixel base script and tracks PageView, ViewContent,
 * AddToCart, InitiateCheckout, Purchase, Lead and CompleteRegistration events.
 */
export class MetaPixel1794500000020 implements MigrationInterface {
  name = "MetaPixel1794500000020";

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "organizations" ADD COLUMN "meta_pixel_id" character varying(32)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "organizations" DROP COLUMN "meta_pixel_id"`);
  }
}
