-- Official weekly timetable (per section) + timed attendance sessions.
-- Run in the Supabase SQL Editor if it is not applied automatically.

ALTER TABLE subjects
  ADD COLUMN IF NOT EXISTS timetable_published_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS section_timetable_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday >= 0 AND weekday <= 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT section_timetable_slots_time CHECK (end_time > start_time),
  CONSTRAINT section_timetable_slots_unique UNIQUE (section_id, weekday, start_time)
);

CREATE INDEX IF NOT EXISTS idx_section_timetable_slots_section
  ON section_timetable_slots(section_id, weekday);

ALTER TABLE attendance_classes
  ADD COLUMN IF NOT EXISTS start_time TIME,
  ADD COLUMN IF NOT EXISTS end_time TIME,
  ADD COLUMN IF NOT EXISTS timetable_slot_id UUID REFERENCES section_timetable_slots(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source VARCHAR(20) DEFAULT 'manual';

CREATE UNIQUE INDEX IF NOT EXISTS unique_attendance_class_slot_date
  ON attendance_classes(timetable_slot_id, class_date)
  WHERE timetable_slot_id IS NOT NULL;

ALTER TABLE section_timetable_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view section_timetable_slots" ON section_timetable_slots;
CREATE POLICY "Users can view section_timetable_slots" ON section_timetable_slots
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins can manage section_timetable_slots" ON section_timetable_slots;
CREATE POLICY "Admins can manage section_timetable_slots" ON section_timetable_slots
  FOR ALL USING (true);

NOTIFY pgrst, 'reload schema';
