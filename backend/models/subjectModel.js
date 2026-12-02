import { ACADEMIC_TERMS } from "../services/academicTerms.js";
import { DataTypes } from "sequelize";
import { sequelize } from "./db.js";
import { Program } from "./programModel.js";

export const Subject = sequelize.define("Subject", {
  code: { 
    type: DataTypes.STRING(20), 
    allowNull: false,
    comment: 'Subject code (e.g., MATH7, GENMATH11)'
  },
  name: {
    type: DataTypes.STRING(200),
    allowNull: true,
    comment: 'Subject display name'
  },
  description: { 
    type: DataTypes.STRING(200), 
    allowNull: false,
    comment: 'Legacy subject title kept synced with name for backward compatibility'
  },
  details: {
    type: DataTypes.TEXT,
    allowNull: true,
    comment: 'Optional subject description'
  },
  units: { 
    type: DataTypes.DECIMAL(4, 1), 
    allowNull: true, 
    defaultValue: null,
    comment: 'Legacy nullable column (not required for JHS/SHS)'
  },
  programCode: { 
    type: DataTypes.STRING(20), 
    allowNull: false,
    comment: 'School level code: JHS or SHS'
  },
  track: {
    type: DataTypes.STRING(100),
    allowNull: true,
    comment: 'SHS track (Academic Track); null for JHS'
  },
  // Legacy strand column preserved for historical records
  strand: { 
    type: DataTypes.STRING(100), 
    allowNull: true,
    comment: 'Legacy SHS strand preserved for historical records'
  },
  // Grade level: 7-10 for JHS, 11-12 for SHS
  gradeLevel: { 
    type: DataTypes.INTEGER, 
    allowNull: false,
    comment: 'Grade level: 7-10 for JHS, 11-12 for SHS'
  },
  semester: { 
    type: DataTypes.ENUM(...ACADEMIC_TERMS),
    validate: {
      isValidTerm(value) {
        if (value !== null && value !== undefined && !ACADEMIC_TERMS.includes(value)) {
          throw new Error("Select a valid trimester");
        }
      }
    },
    allowNull: true,
    comment: 'SHS trimester (1st/2nd/3rd Trimester); null for JHS'
  },
  schoolYear: {
    type: DataTypes.STRING(20),
    allowNull: true,
    comment: 'Academic year (e.g., 2026-2027)'
  },
  teacherId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    comment: 'Legacy optional default subject teacher'
  },
  isActive: { 
    type: DataTypes.BOOLEAN, 
    defaultValue: true,
    comment: 'Whether subject is currently active'
  },
  createdAt: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  updatedAt: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, { 
  tableName: 'subjects',
  timestamps: true,
  comment: 'Academic subjects for all education levels (JHS, SHS, College)'
});

export { sequelize };
