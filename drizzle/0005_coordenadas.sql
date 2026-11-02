ALTER TABLE `par_localidades` ADD `latitud` real;--> statement-breakpoint
ALTER TABLE `par_localidades` ADD `longitud` real;--> statement-breakpoint
-- Coordenadas aproximadas del centro de cada localidad del catálogo base (OpenStreetMap).
UPDATE `par_localidades` SET `latitud` = -1.2491, `longitud` = -78.6168 WHERE `ciudad` = 'Ambato' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -1.8022, `longitud` = -79.5344 WHERE `ciudad` = 'Babahoyo' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -2.9006, `longitud` = -79.0045 WHERE `ciudad` = 'Cuenca' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -2.17, `longitud` = -79.8383 WHERE `ciudad` = 'Durán' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.9682, `longitud` = -79.6517 WHERE `ciudad` = 'Esmeraldas' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -2.1709, `longitud` = -79.9224 WHERE `ciudad` = 'Guayaquil' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -3.4758, `longitud` = -80.2308 WHERE `ciudad` = 'Huaquillas' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.3517, `longitud` = -78.1223 WHERE `ciudad` = 'Ibarra' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.0847, `longitud` = -76.8828 WHERE `ciudad` = 'Lago Agrio' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -0.9352, `longitud` = -78.6155 WHERE `ciudad` = 'Latacunga' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -3.9931, `longitud` = -79.2042 WHERE `ciudad` = 'Loja' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -3.2581, `longitud` = -79.9554 WHERE `ciudad` = 'Machala' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -0.9677, `longitud` = -80.7089 WHERE `ciudad` = 'Manta' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -1.0546, `longitud` = -80.4545 WHERE `ciudad` = 'Portoviejo' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -2.7022, `longitud` = -80.2441 WHERE `ciudad` = 'Posorja' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -1.0225, `longitud` = -79.4604 WHERE `ciudad` = 'Quevedo' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -0.1807, `longitud` = -78.4678 WHERE `ciudad` = 'Quito' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -1.6636, `longitud` = -78.6546 WHERE `ciudad` = 'Riobamba' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -0.253, `longitud` = -79.1754 WHERE `ciudad` = 'Santo Domingo' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.8118, `longitud` = -77.7173 WHERE `ciudad` = 'Tulcán' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.8167, `longitud` = -77.8667 WHERE `ciudad` = 'Chiles' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 10.9685, `longitud` = -74.7813 WHERE `ciudad` = 'Barranquilla' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 4.711, `longitud` = -74.0721 WHERE `ciudad` = 'Bogotá' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 3.8801, `longitud` = -77.0312 WHERE `ciudad` = 'Buenaventura' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 3.4516, `longitud` = -76.532 WHERE `ciudad` = 'Cali' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 10.391, `longitud` = -75.4794 WHERE `ciudad` = 'Cartagena' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.825, `longitud` = -77.6406 WHERE `ciudad` = 'Ipiales' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 6.2442, `longitud` = -75.5812 WHERE `ciudad` = 'Medellín' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 1.2136, `longitud` = -77.2811 WHERE `ciudad` = 'Pasto' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 4.8133, `longitud` = -75.6961 WHERE `ciudad` = 'Pereira' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 2.4448, `longitud` = -76.6147 WHERE `ciudad` = 'Popayán' AND `pais` = 'Colombia' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -12.0566, `longitud` = -77.1181 WHERE `ciudad` = 'Callao' AND `pais` = 'Perú' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -6.7714, `longitud` = -79.8409 WHERE `ciudad` = 'Chiclayo' AND `pais` = 'Perú' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -12.0464, `longitud` = -77.0428 WHERE `ciudad` = 'Lima' AND `pais` = 'Perú' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -5.1945, `longitud` = -80.6328 WHERE `ciudad` = 'Piura' AND `pais` = 'Perú' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -8.1116, `longitud` = -79.0288 WHERE `ciudad` = 'Trujillo' AND `pais` = 'Perú' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -3.5669, `longitud` = -80.4515 WHERE `ciudad` = 'Tumbes' AND `pais` = 'Perú' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.8126, `longitud` = -77.6643 WHERE `ciudad` = 'Rumichaca' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = 0.3472, `longitud` = -76.9031 WHERE `ciudad` = 'San Miguel' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -3.4805, `longitud` = -80.2373 WHERE `ciudad` = 'Huaquillas – Aguas Verdes' AND `pais` = 'Ecuador' AND `latitud` IS NULL;--> statement-breakpoint
UPDATE `par_localidades` SET `latitud` = -4.3845, `longitud` = -79.959 WHERE `ciudad` = 'Macará – La Tina' AND `pais` = 'Ecuador' AND `latitud` IS NULL;
