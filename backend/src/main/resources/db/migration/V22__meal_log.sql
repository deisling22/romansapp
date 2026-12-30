-- What was eaten: portions per meal, a key chosen by the client (repeated requests book only once)
-- and everything needed to take a meal back
ALTER TABLE cook_log ADD COLUMN client_id VARCHAR(40);
UPDATE cook_log SET client_id = 'log-' || id;
ALTER TABLE cook_log ALTER COLUMN client_id SET NOT NULL;
CREATE UNIQUE INDEX idx_cook_log_household_client ON cook_log(household_id, client_id);

ALTER TABLE cook_log ADD COLUMN portions DOUBLE PRECISION;
ALTER TABLE cook_log ADD COLUMN cooked_portions DOUBLE PRECISION;
ALTER TABLE cook_log ADD COLUMN priority_order INTEGER;
ALTER TABLE cook_log ADD COLUMN previous_cooked_at TIMESTAMP;

-- pantry_item_id is no foreign key: stock that is used up leaves the pantry
CREATE TABLE cook_log_stock (
    cook_log_id BIGINT NOT NULL REFERENCES cook_log(id) ON DELETE CASCADE,
    pantry_item_id BIGINT,
    ingredient_name VARCHAR(120) NOT NULL,
    quantity DOUBLE PRECISION NOT NULL,
    unit VARCHAR(20) NOT NULL,
    purchased_at TIMESTAMP NOT NULL,
    expires_on DATE
);
CREATE INDEX idx_cook_log_stock_log ON cook_log_stock(cook_log_id);

ALTER TABLE user_profile ADD COLUMN protein_goal DOUBLE PRECISION;

-- Entered by hand for dishes without ingredients, e.g. a protein bar
ALTER TABLE dish ADD COLUMN calories DOUBLE PRECISION;
ALTER TABLE dish ADD COLUMN protein_grams DOUBLE PRECISION;
