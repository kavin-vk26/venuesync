-- Migration 003: image columns for spaces, layouts, and event posters
ALTER TABLE spaces  ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE layouts ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE events  ADD COLUMN IF NOT EXISTS poster_url TEXT;

-- Assign images to spaces
UPDATE spaces SET image_url = '/assets/main_arena.jpg'                    WHERE id = '00000000-0000-0000-0000-000000000001';
UPDATE spaces SET image_url = '/assets/exhibition_hall_open_exhibition.webp' WHERE id = '00000000-0000-0000-0000-000000000002';
UPDATE spaces SET image_url = '/assets/hospitality_suite_a_reception.webp'   WHERE id = '00000000-0000-0000-0000-000000000003';
UPDATE spaces SET image_url = '/assets/hospitality_suite_b_reception.webp'   WHERE id = '00000000-0000-0000-0000-000000000004';
UPDATE spaces SET image_url = '/assets/north_parking.avif'                   WHERE id = '00000000-0000-0000-0000-000000000005';
UPDATE spaces SET image_url = '/assets/south_parking.webp'                   WHERE id = '00000000-0000-0000-0000-000000000006';

-- Assign images to layouts
UPDATE layouts SET image_url = '/assets/main_arena_concert.webp'     WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Concert';
UPDATE layouts SET image_url = '/assets/main_arena_basketball.webp'  WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Basketball';
UPDATE layouts SET image_url = '/assets/main_arena_boxing.webp'      WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Boxing/MMA';
UPDATE layouts SET image_url = '/assets/main_arena_conference.webp'  WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Conference';
UPDATE layouts SET image_url = '/assets/main_arena_icehockey.webp'   WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Ice Hockey';
UPDATE layouts SET image_url = '/assets/exhibition_hall_open_exhibition.webp' WHERE space_id = '00000000-0000-0000-0000-000000000002' AND name = 'Open Exhibition';
UPDATE layouts SET image_url = '/assets/exhibition_hall_banquet.webp'         WHERE space_id = '00000000-0000-0000-0000-000000000002' AND name = 'Banquet';
UPDATE layouts SET image_url = '/assets/exhibition_hall_theatre.webp'         WHERE space_id = '00000000-0000-0000-0000-000000000002' AND name = 'Theatre';
UPDATE layouts SET image_url = '/assets/hospitality_suite_a_reception.webp'   WHERE space_id = '00000000-0000-0000-0000-000000000003' AND name = 'Reception';
UPDATE layouts SET image_url = '/assets/hospitality_suite_a_board_room.webp'  WHERE space_id = '00000000-0000-0000-0000-000000000003' AND name = 'Boardroom';
UPDATE layouts SET image_url = '/assets/hospitality_suite_b_reception.webp'   WHERE space_id = '00000000-0000-0000-0000-000000000004' AND name = 'Reception';
UPDATE layouts SET image_url = '/assets/hospitality_suite_b_boardroom.webp'   WHERE space_id = '00000000-0000-0000-0000-000000000004' AND name = 'Boardroom';
UPDATE layouts SET image_url = '/assets/north_parking.avif'  WHERE space_id = '00000000-0000-0000-0000-000000000005';
UPDATE layouts SET image_url = '/assets/south_parking.webp'  WHERE space_id = '00000000-0000-0000-0000-000000000006';
