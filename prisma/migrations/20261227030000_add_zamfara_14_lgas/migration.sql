-- Add the official 14 Zamfara State LGAs for staging and beneficiary registration.
INSERT INTO "Lga" ("id", "name", "code", "createdAt") VALUES
('zamfara-lga-anka', 'Anka', 'ZAM-ANK', NOW()),
('zamfara-lga-bakura', 'Bakura', 'ZAM-BAK', NOW()),
('zamfara-lga-birnin-magaji', 'Birnin Magaji', 'ZAM-BMG', NOW()),
('zamfara-lga-bukkuyum', 'Bukkuyum', 'ZAM-BUK', NOW()),
('zamfara-lga-bungudu', 'Bungudu', 'ZAM-BUN', NOW()),
('zamfara-lga-gummi', 'Gummi', 'ZAM-GUM', NOW()),
('zamfara-lga-gusau', 'Gusau', 'ZAM-GUS', NOW()),
('zamfara-lga-kaura-namoda', 'Kaura Namoda', 'ZAM-KNM', NOW()),
('zamfara-lga-maradun', 'Maradun', 'ZAM-MAR', NOW()),
('zamfara-lga-maru', 'Maru', 'ZAM-MRU', NOW()),
('zamfara-lga-shinkafi', 'Shinkafi', 'ZAM-SHI', NOW()),
('zamfara-lga-talata-mafara', 'Talata Mafara', 'ZAM-TMF', NOW()),
('zamfara-lga-tsafe', 'Tsafe', 'ZAM-TSA', NOW()),
('zamfara-lga-zurmi', 'Zurmi', 'ZAM-ZUR', NOW())
ON CONFLICT ("name") DO NOTHING;