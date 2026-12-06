import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Staff, type StaffRole } from '../models/Staff.js';
import { User } from '../models/User.js';

export async function listStaff(_req: Request, res: Response, next: NextFunction) {
  try {
    const staffRows = await Staff.find().sort({ createdAt: -1 }).lean();
    const userIds = staffRows.map((s) => s.userId);
    const users = await User.find({ _id: { $in: userIds } }).lean();
    const uMap = new Map(users.map((u) => [u._id.toString(), u]));

    res.json({
      staff: staffRows.map((s) => {
        const u = uMap.get(s.userId.toString());
        return {
          id: s._id.toString(),
          user_id: s.userId.toString(),
          role_id: s.roleId,
          employee_code: s.employeeCode,
          is_active: s.isActive,
          created_at: s.createdAt.toISOString(),
          profile: u
            ? {
                id: u._id.toString(),
                full_name: u.fullName,
                email: u.email,
                phone: u.phone,
              }
            : undefined,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function createStaffMember(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password, full_name, phone, role_id, employee_code } = req.body as {
      email: string;
      password: string;
      full_name: string;
      phone?: string | null;
      role_id: StaffRole;
      employee_code: string;
    };

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      throw new HttpError(409, 'A user with this email already exists.');
    }

    const normalizedCode = employee_code.trim().toUpperCase();
    const existingCode = await Staff.findOne({ employeeCode: normalizedCode });
    if (existingCode) {
      throw new HttpError(409, 'Employee code already in use.');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      email: normalizedEmail,
      passwordHash,
      fullName: full_name.trim(),
      phone: phone?.trim() || null,
    });

    const staffRow = await Staff.create({
      userId: user._id,
      roleId: role_id,
      employeeCode: normalizedCode,
      isActive: true,
      createdBy: req.auth!.userId,
    });

    await AuditLog.create({
      actorUserId: req.auth!.userId,
      actorStaffId: req.auth!.staffId,
      action: 'CREATE_STAFF',
      entityType: 'staff',
      entityId: staffRow._id.toString(),
      metadata: { email: normalizedEmail, roleId: role_id, employeeCode: normalizedCode },
    });

    res.status(201).json({
      staff: {
        id: staffRow._id.toString(),
        user_id: user._id.toString(),
        role_id: staffRow.roleId,
        employee_code: staffRow.employeeCode,
        is_active: staffRow.isActive,
        created_at: staffRow.createdAt.toISOString(),
        profile: {
          id: user._id.toString(),
          full_name: user.fullName,
          email: user.email,
          phone: user.phone,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateStaffMember(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const { role_id, is_active } = req.body as {
      role_id?: StaffRole;
      is_active?: boolean;
    };

    if (typeof is_active === 'boolean' && id === req.auth!.staffId && !is_active) {
      throw new HttpError(400, 'You cannot deactivate your own SUPER_ADMIN account.');
    }

    const updates: Record<string, unknown> = {};
    if (role_id) updates.roleId = role_id;
    if (typeof is_active === 'boolean') updates.isActive = is_active;

    const updated = await Staff.findByIdAndUpdate(id, { $set: updates }, { new: true });
    if (!updated) throw new HttpError(404, 'Staff member not found.');

    await AuditLog.create({
      actorUserId: req.auth!.userId,
      actorStaffId: req.auth!.staffId,
      action: 'UPDATE_STAFF',
      entityType: 'staff',
      entityId: id,
      metadata: updates,
    });

    res.json({
      staff: {
        id: updated._id.toString(),
        role_id: updated.roleId,
        is_active: updated.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
}
