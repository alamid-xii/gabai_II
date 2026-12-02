import { usePortalSlot } from '../../hooks/usePortalSlot';
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import {
  Calendar, Clock, RefreshCw, Trash2, Pencil, CheckCircle2,
  AlertCircle, BookOpen, UserCheck, Layers, MapPin,
  Filter, Download, ChevronDown, AlertTriangle, ShieldCheck, Info,
  Coffee, Utensils, Search, X, Check
} from "lucide-react";
import { API, tok } from "./registrarConfig";
import { confirmAction } from "../../utils/confirmAction";

// 15-minute intervals from 7:30 AM to 5:30 PM (41 slot marks, 40 intervals)
const TIME_SLOTS = [
  "7:30 AM", "7:45 AM", "8:00 AM", "8:15 AM", "8:30 AM", "8:45 AM",
  "9:00 AM", "9:15 AM", "9:30 AM", "9:45 AM", "10:00 AM", "10:15 AM",
  "10:30 AM", "10:45 AM", "11:00 AM", "11:15 AM", "11:30 AM", "11:45 AM",
  "12:00 PM", "12:15 PM", "12:30 PM", "12:45 PM", "1:00 PM", "1:15 PM",
  "1:30 PM", "1:45 PM", "2:00 PM", "2:15 PM", "2:30 PM", "2:45 PM",
  "3:00 PM", "3:15 PM", "3:30 PM", "3:45 PM", "4:00 PM", "4:15 PM",
  "4:30 PM", "4:45 PM", "5:00 PM", "5:15 PM", "5:30 PM"
];

// Start times: up to 5:15 PM
const START_TIME_OPTIONS = TIME_SLOTS.slice(0, -1);
// End times: from 7:45 AM to 5:30 PM
const END_TIME_OPTIONS = TIME_SLOTS.slice(1);

const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const DAY_CHECKBOXES = [
  { full: "Monday", short: "M" },
  { full: "Tuesday", short: "T" },
  { full: "Wednesday", short: "W" },
  { full: "Thursday", short: "Th" },
  { full: "Friday", short: "Fri" }
];
const DAY_HEADERS = [
  { full: "Monday", short: "Monday" },
  { full: "Tuesday", short: "Tuesday" },
  { full: "Wednesday", short: "Wednesday" },
  { full: "Thursday", short: "Thursday" },
  { full: "Friday", short: "Friday" }
];

// Official Eastern Mindoro College Classroom Schedule Time Blocks
// Grade 7–9 default: Health Break at 8:30 - 8:45am
const EMC_TIME_BLOCKS_EARLY_BREAK = [
  { id: "p1", label: "7:30 - 8:30am", startTime: "7:30 AM", endTime: "8:30 AM", type: "academic" },
  { id: "hb", label: "8:30 - 8:45am", startTime: "8:30 AM", endTime: "8:45 AM", type: "health_break", breakTitle: "Health Break" },
  { id: "p2", label: "8:45 - 9:45am", startTime: "8:45 AM", endTime: "9:45 AM", type: "academic" },
  { id: "p3", label: "9:45 - 10:45am", startTime: "9:45 AM", endTime: "10:45 AM", type: "academic" },
  { id: "p4", label: "10:45 - 11:45am", startTime: "10:45 AM", endTime: "11:45 AM", type: "academic" },
  { id: "lb", label: "11:45 - 12:30", startTime: "11:45 AM", endTime: "12:30 PM", type: "lunch_break", breakTitle: "Lunch Break" },
  { id: "p5", label: "12:30 - 1:30pm", startTime: "12:30 PM", endTime: "1:30 PM", type: "academic" },
  { id: "p6", label: "1:30 - 2:30pm", startTime: "1:30 PM", endTime: "2:30 PM", type: "academic" },
  { id: "p7", label: "2:30 - 3:30pm", startTime: "2:30 PM", endTime: "3:30 PM", type: "academic" },
  { id: "p8", label: "3:30 - 4:30pm", startTime: "3:30 PM", endTime: "4:30 PM", type: "academic" },
  { id: "p9", label: "4:30 - 5:30pm", startTime: "4:30 PM", endTime: "5:30 PM", type: "academic" }
];

// Grade 10+ default: Health Break at 9:30 - 9:45am
const EMC_TIME_BLOCKS_LATE_BREAK = [
  { id: "p1", label: "7:30 - 8:30am", startTime: "7:30 AM", endTime: "8:30 AM", type: "academic" },
  { id: "p2", label: "8:30 - 9:30am", startTime: "8:30 AM", endTime: "9:30 AM", type: "academic" },
  { id: "hb", label: "9:30 - 9:45am", startTime: "9:30 AM", endTime: "9:45 AM", type: "health_break", breakTitle: "Health Break" },
  { id: "p3", label: "9:45 - 10:45am", startTime: "9:45 AM", endTime: "10:45 AM", type: "academic" },
  { id: "p4", label: "10:45 - 11:45am", startTime: "10:45 AM", endTime: "11:45 AM", type: "academic" },
  { id: "lb", label: "11:45 - 12:30", startTime: "11:45 AM", endTime: "12:30 PM", type: "lunch_break", breakTitle: "Lunch Break" },
  { id: "p5", label: "12:30 - 1:30pm", startTime: "12:30 PM", endTime: "1:30 PM", type: "academic" },
  { id: "p6", label: "1:30 - 2:30pm", startTime: "1:30 PM", endTime: "2:30 PM", type: "academic" },
  { id: "p7", label: "2:30 - 3:30pm", startTime: "2:30 PM", endTime: "3:30 PM", type: "academic" },
  { id: "p8", label: "3:30 - 4:30pm", startTime: "3:30 PM", endTime: "4:30 PM", type: "academic" },
  { id: "p9", label: "4:30 - 5:30pm", startTime: "4:30 PM", endTime: "5:30 PM", type: "academic" }
];

const isEarlyHealthBreakSection = (sectionObj, sectionSchedules = []) => {
  // Respect existing saved morning blocks first so a section never gets duplicate Health Break rows
  let hasEarly = false;
  let hasLate = false;
  for (const item of sectionSchedules) {
    const s = parseTimeToMinutes(item.startTime);
    const e = parseTimeToMinutes(item.endTime);
    if ((s === 510 && e === 525) || (s === 525 && e === 585)) hasEarly = true; // 8:30-8:45 or 8:45-9:45
    if ((s === 510 && e === 570) || (s === 570 && e === 585)) hasLate = true;  // 8:30-9:30 or 9:30-9:45
  }
  if (hasLate && !hasEarly) return false;
  if (hasEarly && !hasLate) return true;

  const gradeNum = String(sectionObj?.yearLevel || '').replace(/\D/g, '');
  return ['7', '8', '9'].includes(gradeNum);
};

const getEmcTimeBlocks = (sectionObj, sectionSchedules = []) =>
  isEarlyHealthBreakSection(sectionObj, sectionSchedules)
    ? EMC_TIME_BLOCKS_EARLY_BREAK
    : EMC_TIME_BLOCKS_LATE_BREAK;

// Convert standard time string to minutes from midnight (e.g. "7:30 AM" -> 450)
const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?:\s*([AaPp][Mm]))?$/);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3] ? match[3].toUpperCase() : null;

  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;

  return hours * 60 + minutes;
};

export function SchedulesTab() {
  // Data from database
  const [subjects, setSubjects] = useState([]);
  const [sections, setSections] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [sectionSubjectTeachers, setSectionSubjectTeachers] = useState([]);
  const [, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form states (matching image with user customizations)
  const [scheduleType, setScheduleType] = useState("academic"); // 'academic' | 'health_break' | 'lunch_break'
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [selectedDays, setSelectedDays] = useState([]);
  const [startTime, setStartTime] = useState("7:30 AM");
  const [endTime, setEndTime] = useState("8:30 AM");
  const [room, setRoom] = useState("");
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [subjectQuery, setSubjectQuery] = useState("");
  const [subjectOpen, setSubjectOpen] = useState(false);
  const subjectBoxRef = useRef(null);

  const toggleDay = (day) => {
    if (editingScheduleId) {
      setSelectedDays([day]);
      return;
    }
    setSelectedDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : DAYS_OF_WEEK.filter(d => d === day || prev.includes(d))
    );
  };

  useEffect(() => {
    const handleOutside = (e) => {
      if (subjectBoxRef.current && !subjectBoxRef.current.contains(e.target)) {
        setSubjectOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const handleTypeChange = (type) => {
    setScheduleType(type);
    setSubjectOpen(false);
    if (type === "health_break") {
      const formSectionObj = sections.find(s => String(s.id) === String(selectedSectionId)) || activeSectionObj;
      const earlyBreak = isEarlyHealthBreakSection(formSectionObj);
      setSelectedSubjectId("HEALTH_BREAK");
      setSubjectQuery("");
      setSelectedTeacherId("");
      setStartTime(earlyBreak ? "8:30 AM" : "9:30 AM");
      setEndTime(earlyBreak ? "8:45 AM" : "9:45 AM");
    } else if (type === "lunch_break") {
      setSelectedSubjectId("LUNCH_BREAK");
      setSubjectQuery("");
      setSelectedTeacherId("");
      setStartTime("11:45 AM");
      setEndTime("12:30 PM");
    } else {
      setSelectedSubjectId("");
      setSubjectQuery("");
      setStartTime("7:30 AM");
      setEndTime("8:30 AM");
    }
  };

  // Grid filter states (defaults to Grade 7's first section)
  const [sectionFilter, setSectionFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("all");
  const [conflictOnlyFilter, setConflictOnlyFilter] = useState(false);

  const activeSectionObj = useMemo(() => {
    if (!sectionFilter || sectionFilter === "all") return null;
    return sections.find(s => String(s.id) === String(sectionFilter)) || null;
  }, [sections, sectionFilter]);

  // Portal container for header stats
  const headerContainer = usePortalSlot('registrar-header-slot', true, 'flex-1 flex items-center justify-end gap-2 flex-wrap ml-auto');


  // Fetch all saved data
  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [subjRes, secRes, teacherRes, schedRes] = await Promise.all([
        fetch(`${API}/academic/subjects`, { headers: tok() }).catch(() => null),
        fetch(`${API}/admin/sections`, { headers: tok() }).catch(() => null),
        fetch(`${API}/admin/teachers`, { headers: tok() }).catch(() => null),
        fetch(`${API}/academic/schedules`, { headers: tok() }).catch(() => null),
      ]);

      if (subjRes && subjRes.ok) {
        const d = await subjRes.json();
        setSubjects(Array.isArray(d) ? d : []);
      }

      let secArray = [];
      if (secRes && secRes.ok) {
        const d = await secRes.json();
        secArray = Array.isArray(d) ? d : (d.sections || []);
        setSections(secArray);

        // Default to Grade 7's first section schedule
        const firstG7 = secArray.find(s =>
          String(s.yearLevel) === "7" ||
          String(s.gradeLevel || '').includes("7") ||
          String(s.name || '').toLowerCase().includes("grade 7")
        ) || secArray[0];

        if (firstG7) {
          setSectionFilter(prev => (!prev || prev === "all" ? String(firstG7.id) : prev));
          setSelectedSectionId(prev => prev || String(firstG7.id));
          if (firstG7.room) {
            setRoom(prev => prev || firstG7.room);
          }
        }
      }

      let teacherList = [];
      if (teacherRes && teacherRes.ok) {
        const d = await teacherRes.json();
        teacherList = Array.isArray(d) ? d : (d.teachers || []);
      }

      // Ensure all faculty assigned across sections are always in the teacher dropdown
      const existingNames = new Set(teacherList.map(t => (t.name || '').trim().toLowerCase()));
      secArray.forEach((s, idx) => {
        if (s.instructor && !existingNames.has(s.instructor.trim().toLowerCase())) {
          existingNames.add(s.instructor.trim().toLowerCase());
          teacherList.push({
            id: s.teacherId || 9000 + idx,
            name: s.instructor.trim(),
            email: `${s.instructor.toLowerCase().replace(/[^a-z0-9]/g, '.')}@emc.edu.ph`
          });
        }
      });
      teacherList.sort((a, b) => a.name.localeCompare(b.name));
      setTeachers(teacherList);

      if (schedRes && schedRes.ok) {
        const d = await schedRes.json();
        setSchedules(Array.isArray(d) ? d : []);
      }
    } catch {
      toast.error("Failed to load scheduler data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Keep the left form's Grade & Section synced with whatever section is selected on the timetable
  useEffect(() => {
    if (sectionFilter && sectionFilter !== "all" && String(selectedSectionId) !== String(sectionFilter)) {
      setSelectedSectionId(String(sectionFilter));
      const matchedSec = sections.find(s => String(s.id) === String(sectionFilter));
      if (!editingScheduleId) {
        setRoom(matchedSec?.room || "");
      }
    }
  }, [sectionFilter, selectedSectionId, sections, editingScheduleId]);

  // When a section is selected, auto-fill room and sync the weekly timetable on the left
  const handleSectionSelect = (secId) => {
    setSelectedSectionId(secId);
    if (!secId) return;

    // Immediately reflect on the weekly timetable
    setSectionFilter(String(secId));

    const matchedSec = sections.find(s => String(s.id) === String(secId));
    if (matchedSec && !editingScheduleId) {
      setRoom(matchedSec.room || "");
    }
    // Clear subject and teacher selection when section changes so teacher follows the chosen subject
    setSelectedSubjectId("");
    setSubjectQuery("");
    setSubjectOpen(false);
    setSelectedTeacherId("");
  };

  // Fetch per-section subject teacher assignments whenever the selected section changes
  useEffect(() => {
    if (!selectedSectionId) {
      setSectionSubjectTeachers([]);
      return;
    }
    let cancelled = false;
    fetch(`${API}/admin/sections/${selectedSectionId}/subject-teachers`, { headers: tok() })
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        if (!cancelled) setSectionSubjectTeachers(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setSectionSubjectTeachers([]);
      });
    return () => { cancelled = true; };
  }, [selectedSectionId]);

  const sectionTeacherByCode = useMemo(() => {
    const map = new Map();
    for (const row of sectionSubjectTeachers) {
      if (row.subjectCode && row.teacherId) {
        map.set(String(row.subjectCode).trim().toLowerCase(), {
          teacherId: String(row.teacherId),
          teacherName: row.teacherName || row.instructor || "",
        });
      }
    }
    return map;
  }, [sectionSubjectTeachers]);

  // Filter curriculum subjects matching the selected section's grade level, program, and JHS class type (SSC/Regular)
  const filteredSubjects = useMemo(() => {
    if (!selectedSectionId) return subjects;
    const matchedSec = sections.find(s => String(s.id) === String(selectedSectionId));
    if (!matchedSec) return subjects;

    const matching = subjects.filter(sub => {
      if (sub.programCode && matchedSec.course && sub.programCode !== matchedSec.course) return false;
      if (sub.gradeLevel && matchedSec.yearLevel && Number(sub.gradeLevel) !== Number(matchedSec.yearLevel)) return false;
      if (matchedSec.course === 'JHS' && sub.strand) {
        const secType = matchedSec.strand === 'SSC' ? 'SSC' : 'Regular';
        if (sub.strand !== secType) return false;
      }
      if (matchedSec.course === 'SHS' && matchedSec.strand && sub.strand && sub.strand !== matchedSec.strand) return false;
      return true;
    });

    return matching.length > 0 ? matching : subjects;
  }, [subjects, selectedSectionId, sections]);

  const searchedSubjects = useMemo(() => {
    const q = subjectQuery.trim().toLowerCase();
    if (!q) return filteredSubjects;
    return filteredSubjects.filter(sub => {
      const label = `${sub.name || sub.description || ''} ${sub.code || ''}`.toLowerCase();
      return label.includes(q);
    });
  }, [filteredSubjects, subjectQuery]);

  const selectSubjectOption = (sub) => {
    if (!sub) {
      setSelectedSubjectId("");
      setSubjectQuery("");
      setSubjectOpen(false);
      setSelectedTeacherId("");
      return;
    }
    const displayLabel = `${sub.name || sub.description || sub.code}${sub.code ? ` (${sub.code})` : ""}`;
    setSelectedSubjectId(String(sub.id));
    setSubjectQuery(displayLabel);
    setSubjectOpen(false);
    const secAssigned = sub.code ? sectionTeacherByCode.get(String(sub.code).trim().toLowerCase()) : null;
    const resolvedTeacherId = secAssigned?.teacherId || (sub.teacherId ? String(sub.teacherId) : "");
    if (resolvedTeacherId && teachers.some(t => String(t.id) === resolvedTeacherId)) {
      setSelectedTeacherId(resolvedTeacherId);
    } else {
      setSelectedTeacherId("");
    }
  };

  // Restrict Teacher options to ONLY the teacher(s) assigned to the selected subject for this section
  const subjectTeacherState = useMemo(() => {
    const hasSubject = Boolean(selectedSubjectId || subjectQuery.trim());
    if (!hasSubject) {
      return { hasSubject: false, hasAssigned: false, options: [] };
    }

    const assignedIds = new Set();
    if (selectedSubjectId) {
      const exact = subjects.find(s => String(s.id) === String(selectedSubjectId));
      if (exact) {
        const exactCode = String(exact.code || "").trim().toLowerCase();
        const secAssigned = exactCode ? sectionTeacherByCode.get(exactCode) : null;
        if (secAssigned?.teacherId) assignedIds.add(secAssigned.teacherId);
        if (exact.teacherId) assignedIds.add(String(exact.teacherId));
        const exactName = String(exact.name || exact.description || "").trim().toLowerCase();
        filteredSubjects.forEach(s => {
          const sCode = String(s.code || "").trim().toLowerCase();
          const sName = String(s.name || s.description || "").trim().toLowerCase();
          if ((exactCode && sCode === exactCode) || (exactName && sName === exactName)) {
            const mapped = sCode ? sectionTeacherByCode.get(sCode) : null;
            if (mapped?.teacherId) assignedIds.add(mapped.teacherId);
            if (s.teacherId) assignedIds.add(String(s.teacherId));
          }
        });
      }
    } else {
      const q = subjectQuery.trim().toLowerCase();
      const mapped = sectionTeacherByCode.get(q);
      if (mapped?.teacherId) assignedIds.add(mapped.teacherId);
      filteredSubjects.forEach(s => {
        const sCode = String(s.code || "").trim().toLowerCase();
        const sName = String(s.name || s.description || "").trim().toLowerCase();
        if (sCode === q || sName === q) {
          const secMapped = sCode ? sectionTeacherByCode.get(sCode) : null;
          if (secMapped?.teacherId) assignedIds.add(secMapped.teacherId);
          if (s.teacherId) assignedIds.add(String(s.teacherId));
        }
      });
    }

    const assignedTeachers = teachers.filter(t => assignedIds.has(String(t.id)));
    if (assignedTeachers.length > 0) {
      return { hasSubject: true, hasAssigned: true, options: assignedTeachers };
    }
    return { hasSubject: true, hasAssigned: false, options: teachers };
  }, [selectedSubjectId, subjectQuery, subjects, filteredSubjects, teachers, sectionTeacherByCode]);

  // Convert time string (e.g. "7:30 AM" or "9:45 AM") to slot index (15-min slots)
  const timeToIndex = (tStr) => {
    if (!tStr) return -1;
    const directIdx = TIME_SLOTS.indexOf(tStr);
    if (directIdx !== -1) return directIdx;
    const min = parseTimeToMinutes(tStr);
    if (min === null) return -1;
    const startMin = 7 * 60 + 30; // 7:30 AM = 450 min
    const slotIdx = Math.round((min - startMin) / 15);
    return slotIdx >= 0 && slotIdx < TIME_SLOTS.length ? slotIdx : -1;
  };

  // Pre-fill left-side schedule form when clicking any empty timetable slot
  const handleSelectTimetableCell = (block, day) => {
    setEditingScheduleId(null);
    if (block.type === "health_break") {
      setScheduleType("health_break");
      setSelectedSubjectId("HEALTH_BREAK");
      setSubjectQuery("");
      setSelectedTeacherId("");
      setSelectedDays([...DAYS_OF_WEEK]);
    } else if (block.type === "lunch_break") {
      setScheduleType("lunch_break");
      setSelectedSubjectId("LUNCH_BREAK");
      setSubjectQuery("");
      setSelectedTeacherId("");
      setSelectedDays([...DAYS_OF_WEEK]);
    } else {
      setScheduleType("academic");
      setSelectedDays([day]);
    }
    setStartTime(block.startTime);
    setEndTime(block.endTime);
  };

  // ── Existing schedule conflict detection for all loaded schedules ───────────
  const conflictedScheduleIds = useMemo(() => {
    const ids = new Set();
    const isBreakSched = (item) =>
      item.subjectCode === 'BREAK' ||
      item.subjectCode === 'HEALTH-BREAK' ||
      item.subjectCode === 'LUNCH-BREAK' ||
      item.teacherName === 'No Teacher' ||
      item.teacherName === '—' ||
      (item.subjectName && (item.subjectName.toLowerCase().includes('break') || item.subjectName.toLowerCase().includes('recess')));

    for (let i = 0; i < schedules.length; i++) {
      for (let j = i + 1; j < schedules.length; j++) {
        const a = schedules[i];
        const b = schedules[j];
        if (a.dayOfWeek !== b.dayOfWeek) continue;
        if (a.schoolYear && b.schoolYear && a.schoolYear !== b.schoolYear) continue;
        if (a.semester && b.semester && a.semester !== b.semester) continue;

        const aStart = parseTimeToMinutes(a.startTime);
        const aEnd = parseTimeToMinutes(a.endTime);
        const bStart = parseTimeToMinutes(b.startTime);
        const bEnd = parseTimeToMinutes(b.endTime);
        if (aStart === null || aEnd === null || bStart === null || bEnd === null) continue;

        const hasOverlap = Math.max(aStart, bStart) < Math.min(aEnd, bEnd);
        if (!hasOverlap) continue;

        // Teacher overlap conflict (only applies if neither is a break)
        const neitherIsBreak = !isBreakSched(a) && !isBreakSched(b);
        const sameTeacher = neitherIsBreak && (
          (a.teacherId && b.teacherId && String(a.teacherId) === String(b.teacherId)) ||
          (a.teacherName && b.teacherName && a.teacherName.trim().toLowerCase() === b.teacherName.trim().toLowerCase())
        );

        // Section overlap conflict (two activities for the same section at the same time)
        const sameSection = (a.sectionId && b.sectionId)
          ? String(a.sectionId) === String(b.sectionId)
          : Boolean(a.sectionName && b.sectionName && a.sectionName.trim().toLowerCase() === b.sectionName.trim().toLowerCase());

        // Room overlap conflict (only applies to academic classes, not breaks)
        const sameRoom = neitherIsBreak && Boolean(a.room && b.room && a.room.trim().toLowerCase() === b.room.trim().toLowerCase());

        if (sameTeacher || sameSection || sameRoom) {
          ids.add(a.id);
          ids.add(b.id);
        }
      }
    }
    return ids;
  }, [schedules]);

  // ── Selected Teacher's existing schedule on the selected day(s) ─────────────
  const teacherDaySchedules = useMemo(() => {
    if (!selectedTeacherId || selectedDays.length === 0) return [];
    const matchedTeacher = teachers.find(t => String(t.id) === String(selectedTeacherId));
    const tName = matchedTeacher?.name?.trim()?.toLowerCase();
    return schedules
      .filter(s => {
        if (!selectedDays.includes(s.dayOfWeek)) return false;
        return (s.teacherId && String(s.teacherId) === String(selectedTeacherId)) ||
          (s.teacherName && s.teacherName.trim().toLowerCase() === tName);
      })
      .sort((a, b) => (parseTimeToMinutes(a.startTime) || 0) - (parseTimeToMinutes(b.startTime) || 0));
  }, [selectedTeacherId, selectedDays, schedules, teachers]);

  // ── Real-time Active Conflict Detection for the Current Form Input ───────────
  const activeConflict = useMemo(() => {
    if (selectedDays.length === 0 || !startTime || !endTime) return null;

    const newStart = parseTimeToMinutes(startTime);
    const newEnd = parseTimeToMinutes(endTime);
    if (newStart === null || newEnd === null || newStart >= newEnd) return null;

    const isBreak = scheduleType !== 'academic';
    const targetDays = selectedDays;

    const matchedTeacher = !isBreak ? teachers.find(t => String(t.id) === String(selectedTeacherId)) : null;
    const matchedSec = sections.find(s => String(s.id) === String(selectedSectionId));

    const targetTeacherName = matchedTeacher?.name?.trim()?.toLowerCase();
    const targetSectionName = matchedSec
      ? `grade ${matchedSec.yearLevel} - ${matchedSec.code}`.toLowerCase()
      : null;
    const targetRoom = room ? room.trim().toLowerCase() : null;

    const targetYear = matchedSec?.schoolYear || null;
    const targetSemester = matchedSec?.semester || null;
    const isBreakEntry = (item) =>
      item.subjectCode === 'BREAK' ||
      item.subjectCode === 'HEALTH-BREAK' ||
      item.subjectCode === 'LUNCH-BREAK' ||
      item.teacherName === 'No Teacher' ||
      item.teacherName === '—' ||
      (item.subjectName && (item.subjectName.toLowerCase().includes('break') || item.subjectName.toLowerCase().includes('recess')));

    for (const day of targetDays) {
      for (const s of schedules) {
        if (editingScheduleId && Number(s.id) === Number(editingScheduleId)) continue;
        if (s.dayOfWeek !== day) continue;
        if (targetYear && s.schoolYear && s.schoolYear !== targetYear) continue;
        if (targetSemester && s.semester && s.semester !== targetSemester) continue;

        const existStart = parseTimeToMinutes(s.startTime);
        const existEnd = parseTimeToMinutes(s.endTime);
        if (existStart === null || existEnd === null) continue;

        // Check overlap: max(newStart, existStart) < min(newEnd, existEnd)
        const hasOverlap = Math.max(newStart, existStart) < Math.min(newEnd, existEnd);
        if (!hasOverlap) continue;

        const existingIsBreak = isBreakEntry(s);

        // 1. Teacher Conflict (only for classes with teachers)
        if (!isBreak && !existingIsBreak && matchedTeacher && s.teacherName && s.teacherName !== 'No Teacher' && s.teacherName !== '—') {
          const isSameTeacherId = s.teacherId && String(s.teacherId) === String(selectedTeacherId);
          const isSameTeacherName = s.teacherName && s.teacherName.trim().toLowerCase() === targetTeacherName;
          if (isSameTeacherId || isSameTeacherName) {
            return {
              type: "teacher",
              title: "Teacher Time Slot Conflict",
              description: `${s.teacherName} is already assigned to teach ${s.subjectName} (${s.sectionName}) on ${day} from ${s.startTime} to ${s.endTime}.`,
              conflictSchedule: s
            };
          }
        }

        // 2. Section Conflict: Section cannot have two classes or breaks at the same time
        if (matchedSec) {
          const isSameSection = s.sectionId
            ? String(s.sectionId) === String(selectedSectionId)
            : Boolean(targetSectionName && s.sectionName && s.sectionName.trim().toLowerCase() === targetSectionName);
          if (isSameSection) {
            const teacherNote = s.teacherName && s.teacherName !== 'No Teacher' && s.teacherName !== '—' ? ` with ${s.teacherName}` : '';
            return {
              type: "section",
              title: "Grade & Section Conflict",
              description: `${s.sectionName} is already scheduled for ${s.subjectName}${teacherNote} on ${day} from ${s.startTime} to ${s.endTime}.`,
              conflictSchedule: s
            };
          }
        }

        // 3. Room Conflict: Room cannot be occupied by multiple academic classes simultaneously
        if (!isBreak && !existingIsBreak && targetRoom && s.room && s.room.trim().toLowerCase() === targetRoom) {
          return {
            type: "room",
            title: "Room Booking Conflict",
            description: `Room "${s.room}" is already reserved for ${s.sectionName} (${s.subjectName}) on ${day} from ${s.startTime} to ${s.endTime}.`,
            conflictSchedule: s
          };
        }
      }
    }

    return null;
  }, [selectedDays, startTime, endTime, selectedTeacherId, selectedSectionId, room, schedules, teachers, sections, scheduleType, editingScheduleId]);

  // Handle schedule creation
  const handleScheduleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedSectionId) {
      toast.error("Please select a grade and section");
      return;
    }

    const isBreak = scheduleType !== 'academic';

    if (!isBreak && !selectedSubjectId && !subjectQuery.trim()) {
      toast.error("Please select or type a subject");
      return;
    }
    if (!isBreak && !selectedTeacherId) {
      toast.error("Please select a teacher");
      return;
    }
    if (selectedDays.length === 0) {
      toast.error("Please select at least one day");
      return;
    }

    const startIdx = timeToIndex(startTime);
    const endIdx = timeToIndex(endTime);

    if (startIdx === -1 || endIdx === -1 || startIdx >= endIdx) {
      toast.error("End time must be later than start time");
      return;
    }

    // Block submission if there is an active conflict
    if (activeConflict) {
      toast.error(`Schedule conflict: ${activeConflict.description}`);
      return;
    }

    const matchedSubj = !isBreak ? subjects.find(s => String(s.id) === String(selectedSubjectId)) : null;
    const matchedSec = sections.find(s => String(s.id) === String(selectedSectionId));
    const matchedTeacher = !isBreak ? teachers.find(t => String(t.id) === String(selectedTeacherId)) : null;

    const subjName = isBreak
      ? (scheduleType === 'health_break' ? 'Health Break' : 'Lunch Break')
      : (matchedSubj ? (matchedSubj.name || matchedSubj.description || matchedSubj.code) : (subjectQuery.trim() || "Subject"));
    const secName = matchedSec
      ? `Grade ${matchedSec.yearLevel} - ${matchedSec.code}`
      : "Section";
    const teacherName = isBreak ? "No Teacher" : (matchedTeacher ? matchedTeacher.name : "Teacher");

    setSaving(true);
    try {
      const payload = {
        subjectId: matchedSubj?.id || null,
        subjectCode: isBreak ? (scheduleType === 'health_break' ? 'HEALTH-BREAK' : 'LUNCH-BREAK') : (matchedSubj?.code || null),
        subjectName: subjName,
        sectionId: matchedSec?.id,
        sectionName: secName,
        gradeLevel: matchedSec ? `Grade ${matchedSec.yearLevel}` : null,
        teacherId: matchedTeacher?.id || null,
        teacherName: teacherName,
        dayOfWeek: selectedDays[0],
        days: selectedDays,
        startTime,
        endTime,
        room: room || matchedSec?.room || null,
        schoolYear: matchedSec?.schoolYear || null,
        semester: matchedSec?.semester || null,
        isBreak: isBreak,
      };

      const isEditing = Boolean(editingScheduleId);
      const url = isEditing
        ? `${API}/academic/schedules/${editingScheduleId}`
        : `${API}/academic/schedules`;
      const res = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: tok(),
        body: JSON.stringify(payload),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData.error || resData.message || (isEditing ? "Failed to update schedule" : "Failed to schedule"));

      toast.success(resData.message || (isEditing ? `Updated ${subjName} for ${secName}!` : `Scheduled ${subjName} for ${secName}!`));

      // Update local state immediately
      if (isEditing && resData.schedule) {
        setSchedules(prev => prev.map(item => Number(item.id) === Number(editingScheduleId) ? resData.schedule : item));
        setEditingScheduleId(null);
      } else if (Array.isArray(resData.schedules)) {
        setSchedules(prev => [...prev, ...resData.schedules]);
      } else if (resData.schedule) {
        setSchedules(prev => [...prev, resData.schedule]);
      } else {
        loadAllData();
      }

      // Clear input fields
      if (!isBreak) {
        setSelectedSubjectId("");
        setSubjectQuery("");
        setSubjectOpen(false);
        setSelectedTeacherId("");
      }
      setSelectedDays([]);
    } catch (err) {
      toast.error(err.message || "Failed to save schedule");
    } finally {
      setSaving(false);
    }
  };

  const handleStartEditSchedule = (item, e) => {
    if (e) e.stopPropagation();
    const isBreakItem =
      item.subjectCode === "BREAK" ||
      item.subjectCode === "HEALTH-BREAK" ||
      item.subjectCode === "LUNCH-BREAK" ||
      item.teacherName === "No Teacher" ||
      item.teacherName === "—" ||
      (item.subjectName && (item.subjectName.toLowerCase().includes("break") || item.subjectName.toLowerCase().includes("recess")));

    setEditingScheduleId(item.id);
    if (item.sectionId) {
      setSelectedSectionId(String(item.sectionId));
      setSectionFilter(String(item.sectionId));
    }

    if (isBreakItem) {
      const isLunch = item.subjectCode === "LUNCH-BREAK" || (item.subjectName && item.subjectName.toLowerCase().includes("lunch"));
      setScheduleType(isLunch ? "lunch_break" : "health_break");
      setSelectedSubjectId(isLunch ? "LUNCH_BREAK" : "HEALTH_BREAK");
      setSubjectQuery("");
      setSelectedTeacherId("");
    } else {
      setScheduleType("academic");
      const matchedSub =
        subjects.find(s => item.subjectId && String(s.id) === String(item.subjectId)) ||
        subjects.find(s => item.subjectCode && String(s.code || "").toLowerCase() === String(item.subjectCode).toLowerCase());
      if (matchedSub) {
        setSelectedSubjectId(String(matchedSub.id));
        setSubjectQuery(`${matchedSub.name || matchedSub.description || matchedSub.code}${matchedSub.code ? ` (${matchedSub.code})` : ""}`);
      } else {
        setSelectedSubjectId("");
        setSubjectQuery(item.subjectName || item.subjectCode || "");
      }
      setSelectedTeacherId(item.teacherId ? String(item.teacherId) : "");
    }

    setSelectedDays(item.dayOfWeek ? [item.dayOfWeek] : []);
    setStartTime(item.startTime || "7:30 AM");
    setEndTime(item.endTime || "8:30 AM");
    setRoom(item.room || "");
    setSubjectOpen(false);
  };

  const handleCancelEdit = () => {
    setEditingScheduleId(null);
    setScheduleType("academic");
    setSelectedSubjectId("");
    setSubjectQuery("");
    setSelectedTeacherId("");
    setSelectedDays([]);
    setStartTime("7:30 AM");
    setEndTime("8:30 AM");
  };

  // Delete a schedule
  const handleDeleteSchedule = async (id, e) => {
    if (e) e.stopPropagation();
    if (!(await confirmAction("Are you sure you want to remove this scheduled class?"))) return;

    try {
      const res = await fetch(`${API}/academic/schedules/${id}`, {
        method: "DELETE",
        headers: tok(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to delete schedule");
      toast.success("Schedule removed successfully");
      setSchedules(prev => prev.filter(s => Number(s.id) !== Number(id)));
      if (Number(editingScheduleId) === Number(id)) {
        handleCancelEdit();
      }
    } catch (err) {
      toast.error(err.message || "Failed to delete schedule");
    }
  };

  // Filtered schedules for grid (by default shows Grade 7's first section)
  const displaySchedules = useMemo(() => {
    return schedules.filter(s => {
      if (conflictOnlyFilter && !conflictedScheduleIds.has(s.id)) return false;
      if (sectionFilter && sectionFilter !== "all") {
        const matchesId = s.sectionId && String(s.sectionId) === String(sectionFilter);
        const matchesCode = activeSectionObj && s.sectionName && s.sectionName.toLowerCase().includes(activeSectionObj.code.toLowerCase());
        if (!matchesId && !matchesCode) return false;
      }
      if (teacherFilter !== "all" && String(s.teacherId) !== String(teacherFilter)) return false;
      return true;
    });
  }, [schedules, sectionFilter, teacherFilter, conflictOnlyFilter, conflictedScheduleIds, activeSectionObj]);

  return (
    <div className="space-y-6">
      {/* Portaled Header Stats */}
      {headerContainer &&
        createPortal(
          <div className="flex items-center gap-2 flex-wrap">

            <span className="text-xs bg-[#EEF2FF] text-[#102A71] font-semibold px-2.5 py-1 rounded-full border border-[#102A71]/15">
              {schedules.length} Scheduled Classes
            </span>
            <span className="text-xs bg-emerald-50 text-emerald-700 font-semibold px-2.5 py-1 rounded-full border border-emerald-200">
              {sections.length} Sections
            </span>
            <span className="text-xs bg-blue-50 text-blue-700 font-semibold px-2.5 py-1 rounded-full border border-blue-200">
              {teachers.length} Teachers
            </span>
            <button
              onClick={loadAllData}
              className="p-1.5 text-gray-500 hover:text-[#001840] hover:bg-gray-100 rounded-lg transition-colors ml-1"
              title="Refresh"
            >
              <RefreshCw size={15} />
            </button>
          </div>,
          headerContainer
        )}

      {/* Main Two-Column Layout (Form on Left, Timetable on Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ── LEFT PANEL: Scheduling Form (lg:col-span-4) ─────── */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5 sticky top-20">
          <form onSubmit={handleScheduleSubmit} className="space-y-4">
            {editingScheduleId && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Pencil size={13} className="text-amber-600" />
                  Editing scheduled item
                </span>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-xs font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* 1. Grade and Section (above Subject) */}
            <div>
              <label className="block text-sm font-semibold text-gray-800 mb-1.5">
                Grade and Section
              </label>
              <select
                value={selectedSectionId}
                onChange={(e) => handleSectionSelect(e.target.value)}
                required
                className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white font-medium text-gray-800 shadow-xs"
              >
                <option value="">Select Grade & Section</option>
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    Grade {sec.yearLevel} - {sec.code} ({sec.course}{sec.strand ? ` · ${sec.strand}` : ""})
                  </option>
                ))}
              </select>
            </div>

            {/* Schedule Category Selector */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">
                Schedule Type
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-gray-100 rounded-xl border border-gray-200/80">
                <button
                  type="button"
                  onClick={() => handleTypeChange("academic")}
                  className={`py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${scheduleType === "academic"
                    ? "bg-white text-[#001840] shadow-xs border border-gray-200/60"
                    : "text-gray-600 hover:text-gray-900"
                    }`}
                >
                  <BookOpen size={13} />
                  <span>Subject</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange("health_break")}
                  className={`py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${scheduleType === "health_break"
                    ? "bg-amber-100 text-amber-900 shadow-xs border border-amber-300"
                    : "text-gray-600 hover:text-gray-900"
                    }`}
                >
                  <Coffee size={13} className="text-amber-700" />
                  <span>Health Break</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange("lunch_break")}
                  className={`py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${scheduleType === "lunch_break"
                    ? "bg-orange-100 text-orange-950 shadow-xs border border-orange-300"
                    : "text-gray-600 hover:text-gray-900"
                    }`}
                >
                  <Utensils size={13} className="text-orange-700" />
                  <span>Lunch Break</span>
                </button>
              </div>
            </div>

            {/* Academic Mode: Subject & Teacher Selection */}
            {scheduleType === "academic" ? (
              <>
                {/* 2. Subject (searchable & typeable combobox) */}
                <div ref={subjectBoxRef} className="relative">
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">
                    Subject
                  </label>
                  <div className="relative">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={subjectQuery}
                      onFocus={() => setSubjectOpen(true)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSubjectQuery(val);
                        setSubjectOpen(true);
                        if (!val.trim()) {
                          setSelectedSubjectId("");
                        } else if (selectedSubjectId) {
                          const current = filteredSubjects.find(s => String(s.id) === String(selectedSubjectId));
                          const currentLabel = current
                            ? `${current.name || current.description || current.code}${current.code ? ` (${current.code})` : ""}`
                            : "";
                          if (currentLabel.toLowerCase() !== val.trim().toLowerCase()) {
                            setSelectedSubjectId("");
                          }
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setSubjectOpen(false);
                      }}
                      placeholder="Type or search subject..."
                      autoComplete="off"
                      required
                      className="w-full border border-gray-200 rounded-xl pl-9 pr-14 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white font-medium text-gray-800 shadow-xs"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                      {(subjectQuery || selectedSubjectId) && (
                        <button
                          type="button"
                          onClick={() => selectSubjectOption(null)}
                          title="Clear subject"
                          className="p-1 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                        >
                          <X size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSubjectOpen(prev => !prev)}
                        tabIndex={-1}
                        aria-label="Toggle subject list"
                        className="p-1 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                      >
                        <ChevronDown size={15} className={`transition-transform ${subjectOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                  </div>

                  {subjectOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-xl shadow-lg max-h-56 overflow-y-auto py-1">
                      {searchedSubjects.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-gray-500">
                          No matching curriculum subject — press Schedule to use &quot;{subjectQuery.trim()}&quot;.
                        </div>
                      ) : (
                        searchedSubjects.map((sub) => {
                          const isSelected = String(selectedSubjectId) === String(sub.id);
                          const title = sub.name || sub.description || sub.code;
                          const secAssigned = sub.code ? sectionTeacherByCode.get(String(sub.code).trim().toLowerCase()) : null;
                          const assignedTeacher =
                            secAssigned?.teacherName ||
                            (sub.teacherId ? teachers.find(t => String(t.id) === String(sub.teacherId))?.name : null);
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => selectSubjectOption(sub)}
                              className={`w-full text-left px-3.5 py-2 text-sm flex items-center justify-between gap-2 transition-colors ${isSelected
                                ? "bg-[#EEF2FF] text-[#001840] font-semibold"
                                : "text-gray-700 hover:bg-gray-50"
                                }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate">{title}</div>
                                <div className="text-[11px] text-gray-400 truncate">
                                  {sub.code && <span className="font-mono">{sub.code}</span>}
                                  {sub.code && assignedTeacher && " · "}
                                  {assignedTeacher && <span>{assignedTeacher}</span>}
                                </div>
                              </div>
                              {isSelected && <Check size={14} className="shrink-0 text-[#001840]" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                {/* 3. Teacher (filtered strictly to assigned subject teacher(s)) */}
                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">
                    Teacher
                  </label>
                  <select
                    value={selectedTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    disabled={!subjectTeacherState.hasSubject}
                    required
                    className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white font-medium text-gray-800 shadow-xs disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {!subjectTeacherState.hasSubject
                        ? "Select a subject first"
                        : "Select Teacher"}
                    </option>
                    {subjectTeacherState.options.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {subjectTeacherState.hasSubject && !subjectTeacherState.hasAssigned && (
                    <p className="text-[11px] text-amber-600 mt-1">
                      No assigned teacher found for this subject — showing all teachers.
                    </p>
                  )}

                  {/* Teacher Daily Commitment & Load Insight */}
                  {selectedTeacherId && (
                    <div className="mt-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs space-y-1">
                      <div className="flex items-center justify-between text-gray-700 font-semibold">
                        <span className="flex items-center gap-1 text-[11px] text-gray-700">
                          <Clock size={12} className="text-[#001840]" />
                          <span>
                            {selectedDays.length > 0
                              ? `${selectedDays.map(d => DAY_CHECKBOXES.find(b => b.full === d)?.short || d).join(", ")} Schedule:`
                              : "Selected Day Schedule:"}
                          </span>
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600 font-medium">
                          {teacherDaySchedules.length} class{teacherDaySchedules.length !== 1 ? 'es' : ''}
                        </span>
                      </div>
                      {teacherDaySchedules.length === 0 ? (
                        <p className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                          <CheckCircle2 size={12} /> Completely open on selected day{selectedDays.length > 1 ? "s" : ""}
                        </p>
                      ) : (
                        <div className="space-y-1 pt-0.5 max-h-24 overflow-y-auto">
                          {teacherDaySchedules.map((s) => (
                            <div key={s.id} className="text-[11px] flex items-center justify-between bg-white px-2 py-1 rounded-md border border-gray-100 text-gray-700">
                              <span className="font-semibold text-gray-900">{s.startTime}–{s.endTime}</span>
                              <span className="text-gray-500 truncate max-w-[140px] text-[10px]">{s.subjectName}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Break Mode: Info banner showing no teacher needed */
              <div className={`p-3.5 rounded-xl border space-y-2 ${scheduleType === "lunch_break"
                ? "bg-orange-50/70 border-orange-200"
                : "bg-amber-50/70 border-amber-200"
                }`}>
                <div className="flex items-center gap-2.5">
                  {scheduleType === "lunch_break" ? (
                    <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold shrink-0">
                      <Utensils size={16} />
                    </div>
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold shrink-0">
                      <Coffee size={16} />
                    </div>
                  )}
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">
                      {scheduleType === "lunch_break" ? "Lunch Break (Midday Meal)" : "Health Break (Recess / Wellness)"}
                    </h4>
                    <p className="text-[11px] text-gray-600">
                      No teacher required • Reserved break period for students
                    </p>
                  </div>
                </div>
                <div className="pt-1 border-t border-gray-200/50 flex items-center gap-1.5 text-[11px] text-gray-500 font-medium">
                  <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                  <span>No teacher conflict checks will apply to this time slot.</span>
                </div>
              </div>
            )}

            {/* 4. Day of Week Checkboxes (M, T, W, Th, Fri) */}
            <div>
              <label className="block text-sm font-semibold text-gray-800 mb-2">
                Day of Week
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {DAY_CHECKBOXES.map(({ full, short }) => {
                  const checked = selectedDays.includes(full);
                  return (
                    <label
                      key={full}
                      className={`flex items-center justify-center gap-1.5 py-2 px-1.5 rounded-xl border text-xs font-bold cursor-pointer select-none transition-all ${checked
                        ? "bg-[#001840] border-[#001840] text-white shadow-xs"
                        : "bg-white border-gray-200 text-gray-700 hover:border-[#001840]/40 hover:bg-gray-50"
                        }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDay(full)}
                        className="w-3.5 h-3.5 rounded accent-[#F5C400] cursor-pointer"
                      />
                      <span>{short}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 5. Start Time & End Time */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-1.5">
                  Start Time
                </label>
                <select
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white font-medium text-gray-800 shadow-xs"
                >
                  {START_TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-1.5">
                  End Time
                </label>
                <select
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white font-medium text-gray-800 shadow-xs"
                >
                  {END_TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* ── Real-Time Conflict Prevention Feedback ─────────────────────── */}
            {activeConflict ? (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl space-y-1.5 animate-in fade-in duration-150">
                <div className="flex items-center gap-1.5 text-red-700 font-bold text-xs">
                  <AlertTriangle size={15} className="shrink-0 text-red-600" />
                  <span>{activeConflict.title}</span>
                </div>
                <p className="text-xs text-red-700 leading-relaxed font-medium">
                  {activeConflict.description}
                </p>
                <div className="text-[11px] text-red-600 bg-white/70 p-2 rounded-lg border border-red-100 flex items-center gap-1.5">
                  <Info size={13} className="shrink-0" />
                  <span>Please choose a different time slot or remove the overlapping schedule item.</span>
                </div>
              </div>
            ) : selectedSectionId && (scheduleType !== "academic" || selectedTeacherId) ? (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs flex items-center gap-2 text-emerald-800">
                <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                <span>Time slot is clear and ready to schedule.</span>
              </div>
            ) : null}

            {/* Action Button: Protected against conflicts */}
            <div className="pt-2">
              {activeConflict ? (
                <button
                  type="button"
                  disabled
                  className="w-full py-3 bg-red-100 border border-red-200 text-red-700 font-bold rounded-xl text-sm flex items-center justify-center gap-2 cursor-not-allowed opacity-90 shadow-xs"
                  title="Resolve the conflicting time slot to proceed"
                >
                  <AlertTriangle size={16} />
                  Cannot Schedule (Conflict Detected)
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving}
                  className={`w-full py-3 text-white font-bold rounded-xl text-sm transition-all shadow-md hover:shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer ${scheduleType === "health_break"
                    ? "bg-[#d97706] hover:bg-[#b45309]"
                    : scheduleType === "lunch_break"
                      ? "bg-[#ea580c] hover:bg-[#c2410c]"
                      : "bg-[#16a34a] hover:bg-[#15803d]"
                    }`}
                >
                  {saving ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      {editingScheduleId ? "Updating..." : "Scheduling..."}
                    </>
                  ) : editingScheduleId ? (
                    <>
                      <CheckCircle2 size={16} />
                      Update Schedule
                    </>
                  ) : (
                    <>
                      {scheduleType === "health_break" ? (
                        <>
                          <Coffee size={16} />
                          Schedule Health Break
                        </>
                      ) : scheduleType === "lunch_break" ? (
                        <>
                          <Utensils size={16} />
                          Schedule Lunch Break
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={16} />
                          Schedule Class
                        </>
                      )}
                    </>
                  )}
                </button>
              )}
            </div>
          </form>
        </div>

        {/* ── RIGHT PANEL: Timetable Grid (lg:col-span-8) ───── */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col">
          {/* Top Filter & Toolbar for the grid */}
          <div className="p-4 border-b border-gray-100 bg-gray-50/60 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-[#001840]" />
              <span className="font-bold text-xs uppercase tracking-wider text-[#001840]">
                {activeSectionObj ? `Grade ${activeSectionObj.yearLevel} - ${activeSectionObj.code} Timetable` : "Weekly Class Timetable"}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Conflict filter toggle button if any conflict exists */}
              {conflictedScheduleIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setConflictOnlyFilter(prev => !prev)}
                  className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1 transition-all cursor-pointer ${conflictOnlyFilter
                    ? 'bg-red-500 text-white border-red-600 shadow-xs'
                    : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    }`}
                  title={conflictOnlyFilter ? "Click to view all scheduled classes" : "Filter grid to only show overlapping classes"}
                >
                  <AlertTriangle size={12} />
                  <span>{conflictOnlyFilter ? 'Show All Classes' : `Filter ${conflictedScheduleIds.size} Conflict(s)`}</span>
                </button>
              )}

              {/* Filter by Section */}
              <div className="relative">
                <select
                  value={sectionFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSectionFilter(val);
                    if (val && val !== "all") {
                      handleSectionSelect(val);
                    }
                  }}
                  className="text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white font-medium focus:outline-none focus:ring-1 focus:ring-[#001840]"
                >
                  <option value="all">All Sections ({sections.length})</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Grade {s.yearLevel} - {s.code}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filter by Teacher */}
              <div className="relative">
                <select
                  value={teacherFilter}
                  onChange={(e) => setTeacherFilter(e.target.value)}
                  className="text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white font-medium focus:outline-none focus:ring-1 focus:ring-[#001840]"
                >
                  <option value="all">All Teachers ({teachers.length})</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Official EMC Classroom Schedule Table */}
          <div className="overflow-x-auto p-4">
            {/* Adviser Strip */}
            {activeSectionObj?.instructor && (
              <div className="mb-2.5 flex items-center justify-end px-1">
                <div className="text-xs text-gray-600 font-medium">
                  Adviser: <span className="font-semibold text-[#001840]">{activeSectionObj.instructor}</span>
                </div>
              </div>
            )}

            <div className="min-w-[680px]">
              {(() => {
                // Build rows: all 11 official EMC time blocks (Grade 7-9: 8:30-8:45am break, Grade 10+: 9:30-9:45am break) + any custom-time blocks
                const blockKey = (st, et) => `${parseTimeToMinutes(st)}-${parseTimeToMinutes(et)}`;
                const rowsMap = new Map();
                const sectionTimeBlocks = getEmcTimeBlocks(activeSectionObj, displaySchedules);
                sectionTimeBlocks.forEach((b) => {
                  rowsMap.set(blockKey(b.startTime, b.endTime), { ...b, itemsByDay: {} });
                });

                displaySchedules.forEach((item) => {
                  const sMin = parseTimeToMinutes(item.startTime);
                  const eMin = parseTimeToMinutes(item.endTime);
                  if (sMin === null || eMin === null || !DAYS_OF_WEEK.includes(item.dayOfWeek)) return;
                  const exactKey = `${sMin}-${eMin}`;
                  let targetRow = rowsMap.get(exactKey);

                  // If an item doesn't exactly match a standard block, place it in an overlapping standard block if same startTime, else create a custom row
                  if (!targetRow) {
                    const sameStart = [...rowsMap.values()].find(
                      (r) => parseTimeToMinutes(r.startTime) === sMin
                    );
                    if (sameStart && eMin <= parseTimeToMinutes(sameStart.endTime)) {
                      targetRow = sameStart;
                    } else {
                      const compactLabel = `${item.startTime.replace(/\s*(AM|PM)/i, "")} - ${item.endTime.toLowerCase().replace(/\s+/g, "")}`;
                      targetRow = {
                        id: `custom-${exactKey}`,
                        label: compactLabel,
                        startTime: item.startTime,
                        endTime: item.endTime,
                        type: "academic",
                        itemsByDay: {},
                      };
                      rowsMap.set(exactKey, targetRow);
                    }
                  }

                  if (!targetRow.itemsByDay[item.dayOfWeek]) {
                    targetRow.itemsByDay[item.dayOfWeek] = [];
                  }
                  targetRow.itemsByDay[item.dayOfWeek].push(item);
                });

                const sortedRows = [...rowsMap.values()].sort(
                  (a, b) => (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
                );

                return (
                  <table className="w-full border-collapse border border-slate-400 text-center table-fixed">
                    <thead>
                      <tr className="bg-[#A8B5C4] text-[#001840]">
                        <th className="w-[125px] border border-slate-400 py-2.5 px-2 text-xs font-bold">
                          Time
                        </th>
                        {DAY_HEADERS.map((dh) => (
                          <th key={dh.full} className="border border-slate-400 py-2.5 px-2 text-xs font-bold">
                            {dh.short}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRows.map((row) => {
                        const isBreakRow = row.type === "health_break" || row.type === "lunch_break";
                        const rowHasAnyItems = DAYS_OF_WEEK.some((d) => (row.itemsByDay[d] || []).length > 0);
                        const isVacantRow = !isBreakRow && !rowHasAnyItems;

                        return (
                          <tr
                            key={row.id}
                            className={
                              isBreakRow
                                ? "bg-[#D9BE96]/75"
                                : isVacantRow
                                  ? "bg-[#BCC6D2]/60"
                                  : "bg-[#E6ECEF]/55"
                            }
                          >
                            {/* Time Column */}
                            <td className="border border-slate-400 px-2 py-3 text-[11.5px] font-semibold text-gray-800 whitespace-nowrap bg-[#D3DCE6]/70">
                              {row.label}
                            </td>

                            {/* Monday - Friday Cells */}
                            {DAYS_OF_WEEK.map((day) => {
                              const cellItems = row.itemsByDay[day] || [];
                              const isSelectedSlot =
                                !isBreakRow &&
                                selectedDays.includes(day) &&
                                startTime === row.startTime &&
                                endTime === row.endTime;

                              return (
                                <td
                                  key={`${row.id}-${day}`}
                                  onClick={() => {
                                    if (cellItems.length === 0) {
                                      handleSelectTimetableCell(row, day);
                                    }
                                  }}
                                  title={
                                    cellItems.length === 0
                                      ? `Click to schedule ${day} (${row.label})`
                                      : undefined
                                  }
                                  className={`border border-slate-400 px-1.5 py-2 align-middle relative transition-colors ${cellItems.length === 0
                                    ? isBreakRow
                                      ? "cursor-pointer hover:bg-[#D9BE96]"
                                      : "cursor-pointer hover:bg-blue-50/80"
                                    : ""
                                    } ${isSelectedSlot ? "ring-2 ring-inset ring-[#001840] bg-blue-50/70" : ""}`}
                                >
                                  {cellItems.length === 0 ? (
                                    isBreakRow ? (
                                      <span className="text-xs font-medium text-amber-950/75 select-none">
                                        {row.breakTitle}
                                      </span>
                                    ) : (
                                      <div className="min-h-[34px] flex items-center justify-center">
                                        <span className="text-[10px] text-gray-400 opacity-0 hover:opacity-100 select-none">
                                          + Add
                                        </span>
                                      </div>
                                    )
                                  ) : (
                                    <div className="space-y-1.5">
                                      {cellItems.map((item) => {
                                        const isBreakItem =
                                          item.subjectCode === "BREAK" ||
                                          item.subjectCode === "HEALTH-BREAK" ||
                                          item.subjectCode === "LUNCH-BREAK" ||
                                          item.teacherName === "No Teacher" ||
                                          item.teacherName === "—" ||
                                          (item.subjectName &&
                                            (item.subjectName.toLowerCase().includes("break") ||
                                              item.subjectName.toLowerCase().includes("recess")));
                                        const hasConflict = conflictedScheduleIds.has(item.id);

                                        return (
                                          <div
                                            key={item.id}
                                            className={`relative group rounded-md px-1 py-1 transition-all ${hasConflict
                                              ? "bg-red-100/90 border border-red-400 text-red-950"
                                              : isBreakItem
                                                ? "text-amber-950"
                                                : "hover:bg-white/70"
                                              }`}
                                          >
                                            {hasConflict && (
                                              <div className="inline-flex items-center gap-0.5 text-[9px] font-bold text-red-700 mb-0.5">
                                                <AlertTriangle size={9} /> Conflict
                                              </div>
                                            )}

                                            {isBreakItem ? (
                                              <div className="text-xs font-semibold text-amber-950 leading-snug">
                                                {item.subjectName}
                                              </div>
                                            ) : (
                                              <>
                                                <div
                                                  title={item.subjectName || item.subjectCode}
                                                  className="text-[11.5px] font-extrabold uppercase tracking-tight text-gray-950 leading-tight break-words"
                                                >
                                                  {item.subjectCode || item.subjectName}
                                                </div>
                                                {item.teacherName && (
                                                  <div className="text-[11px] italic text-gray-800 leading-tight mt-0.5 truncate">
                                                    {item.teacherName}
                                                  </div>
                                                )}
                                                {sectionFilter === "all" && item.sectionName && (
                                                  <div className="text-[9.5px] font-semibold text-[#102A71] mt-0.5 truncate">
                                                    {item.sectionName}
                                                  </div>
                                                )}
                                              </>
                                            )}

                                            <div className="absolute top-0.5 right-0.5 flex items-center gap-1 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity z-20">
                                              <button
                                                type="button"
                                                onClick={(e) => handleStartEditSchedule(item, e)}
                                                className="inline-flex items-center justify-center w-6 h-6 bg-amber-100 text-amber-700 rounded-md hover:bg-amber-200 cursor-pointer shadow-xs transition-colors"
                                                title="Edit schedule"
                                                aria-label="Edit schedule"
                                              >
                                                <Pencil size={11} />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={(e) => handleDeleteSchedule(item.id, e)}
                                                className="inline-flex items-center justify-center w-6 h-6 bg-red-100 text-red-600 rounded-md hover:bg-red-200 cursor-pointer shadow-xs transition-colors"
                                                title="Delete schedule"
                                                aria-label="Delete schedule"
                                              >
                                                <Trash2 size={11} />
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
            <p className="mt-2.5 text-[11px] text-gray-400 text-right">
              Tip: Click any empty cell to auto-fill Day &amp; Time in the scheduler form.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SchedulesTab;
