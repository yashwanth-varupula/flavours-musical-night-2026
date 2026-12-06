import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { signAccessToken } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { Staff } from '../models/Staff.js';
import { User } from '../models/User.js';

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const staff = await Staff.findOne({ userId: user._id });
    if (!staff) {
      throw new HttpError(403, 'Account has no staff role assigned.');
    }
    if (!staff.isActive) {
      throw new HttpError(403, 'Your staff account is currently deactivated. Contact Super Admin.');
    }

    const token = signAccessToken({
      userId: user._id.toString(),
      staffId: staff._id.toString(),
      roleId: staff.roleId,
    });

    res.json({
      token,
      staff: {
        id: staff._id.toString(),
        user_id: user._id.toString(),
        role_id: staff.roleId,
        employee_code: staff.employeeCode,
        is_active: staff.isActive,
        created_at: staff.createdAt.toISOString(),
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

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.auth) throw new HttpError(401, 'Unauthorized');
    const [user, staff] = await Promise.all([
      User.findById(req.auth.userId).lean(),
      Staff.findById(req.auth.staffId).lean(),
    ]);
    if (!user || !staff) throw new HttpError(401, 'Unauthorized');

    res.json({
      staff: {
        id: staff._id.toString(),
        user_id: user._id.toString(),
        role_id: staff.roleId,
        employee_code: staff.employeeCode,
        is_active: staff.isActive,
        created_at: staff.createdAt.toISOString(),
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
