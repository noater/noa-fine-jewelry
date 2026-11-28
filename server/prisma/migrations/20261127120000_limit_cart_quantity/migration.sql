
-- Keep each customer cart item between 1 and 20 pieces.
-- PostgreSQL enforces this even for concurrent requests.

ALTER TABLE "CartItem"
ADD CONSTRAINT "CartItem_quantity_range_check"
CHECK ("quantity" BETWEEN 1 AND 20);
