INSERT INTO products
(name,slug,description,category,price_kobo,stock,image_url,sku,featured)
VALUES
('Apple iPhone 16 Pro 256GB','apple-iphone-16-pro-256gb','Apple iPhone 16 Pro with A18 Pro chip, advanced camera system and 256GB storage.','Phones',185000000,5,'https://commons.wikimedia.org/wiki/Special:FilePath/Apple_iPhone_16_Pro_256GB_Back_view_of_iPhone_16_Pro_White_Titanium.jpg','DREEP-IPH16PRO',TRUE),
('Samsung Galaxy S25 256GB','samsung-galaxy-s25-256gb','Samsung Galaxy S25 with Galaxy AI, Dynamic AMOLED display and 256GB storage.','Phones',125000000,8,'https://commons.wikimedia.org/wiki/Special:FilePath/Galaxy_S25_Black.png','DREEP-GS25',TRUE),
('Samsung Galaxy S25 Ultra 512GB','samsung-galaxy-s25-ultra-512gb','Samsung Galaxy S25 Ultra with S Pen, premium camera system and 512GB storage.','Phones',195000000,4,'https://commons.wikimedia.org/wiki/Special:FilePath/Galaxy_S25_Black_%28front%29.png','DREEP-GS25U',TRUE),
('Apple AirPods Pro 2','apple-airpods-pro-2','Apple AirPods Pro 2 with Active Noise Cancellation, Transparency mode and USB-C charging.','Audio',42000000,12,'https://images.unsplash.com/photo-1603351154351-5e2d0600bb77?w=900','DREEP-APP2',TRUE),
('Sony WH-1000XM5 Wireless Headphones','sony-wh1000xm5','Sony WH-1000XM5 wireless headphones with premium noise cancellation.','Audio',65000000,6,'https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?w=900','DREEP-SONYXM5',TRUE),
('Apple Watch Series 10 GPS','apple-watch-series-10','Apple Watch Series 10 GPS with health, fitness and smart notifications.','Smartwatches',75000000,5,'https://images.unsplash.com/photo-1434493789847-2f02dc6ca35d?w=900','DREEP-AW10',TRUE),
('Anker 20,000mAh Power Bank','anker-20000mah-powerbank','Anker portable 20,000mAh power bank for everyday charging.','Accessories',28000000,15,'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?w=900','DREEP-ANK20',FALSE),
('JBL Flip 6 Bluetooth Speaker','jbl-flip-6','JBL Flip 6 portable waterproof Bluetooth speaker.','Audio',55000000,7,'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=900','DREEP-JBLFLIP6',TRUE)
ON CONFLICT(slug) DO NOTHING;
