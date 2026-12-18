import express from 'express';
import { getRegistrarDashboard } from '../controllers/registrarDashboardController.js';
import { sequelize } from '../models/db.js';
import { authenticateToken, requireRegistrar } from '../middleware/auth.js';
import {
  getRegistrarStats,
  getRegistrarEnrollments,
  getSuggestedStudentNumber,
  updateStudentNumber,
  verifyEnrollment,
  returnEnrollment,
  rejectEnrollment,
  approveEnrollment,
  scheduleSSCExam,
  bulkScheduleSSCExam,
  recordSSCResult,
  updateLifeStatus,
  getStudentsByLifeStatus,
  assignEnrollmentSection,
  removeEnrollmentSection,
} from '../controllers/registrarController.js';
import {
  getGraduationCandidates,
  getBatchSoData,
  markBatchGraduated,
} from '../controllers/graduationController.js';
import { sanitizeBody, validateRemarks, validateSSCSchedule, validateSSCResult } from '../middleware/validate.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireRegistrar);

// Dashboard
router.get('/dashboard', getRegistrarDashboard);
router.get('/stats', getRegistrarStats);

// Enrollment list & Student ID Number helpers
router.get('/enrollments', getRegistrarEnrollments);
router.get('/enrollments/next-student-number', getSuggestedStudentNumber);
router.put('/enrollments/:id/student-number', sanitizeBody, updateStudentNumber);

// Verify enrollment
router.post('/enrollments/:id/verify', sanitizeBody, validateRemarks, verifyEnrollment);

// Approve enrollment
router.post('/enrollments/:id/approve', sanitizeBody, validateRemarks, approveEnrollment);

// Return enrollment to student with remarks
router.post('/enrollments/:id/return', sanitizeBody, validateRemarks, returnEnrollment);

// Reject enrollment with reason (allows student to submit a new corrected application)
router.post('/enrollments/:id/reject', sanitizeBody, validateRemarks, rejectEnrollment);

// SSC — single schedule & result
router.put('/enrollments/:id/ssc-schedule', sanitizeBody, validateSSCSchedule, scheduleSSCExam);
router.put('/enrollments/:id/ssc-result', sanitizeBody, validateSSCResult, recordSSCResult);

// SSC — bulk schedule
router.post('/enrollments/bulk-ssc-schedule', sanitizeBody, bulkScheduleSSCExam);

// ── Student Life Status ───────────────────────────────────────────────────────
// Update a student's life status (dropped, transferred out, retained, etc.)
router.put('/enrollments/:id/life-status', sanitizeBody, updateLifeStatus);

// Get enrolled students filterable by life status
router.get('/students', getStudentsByLifeStatus);

// ── Section Assignment ───────────────────────────────────────────────────────
router.post('/enrollments/:id/assign-section', sanitizeBody, assignEnrollmentSection);
router.delete('/enrollments/:id/assign-section', removeEnrollmentSection);

// ── Grade 12 Graduation / DepEd Special Order (SO) ───────────────────────────
router.get('/graduation/candidates', getGraduationCandidates);
router.get('/graduation/batch-so', getBatchSoData);
router.post('/graduation/mark-graduated', sanitizeBody, markBatchGraduated);

export default router;
