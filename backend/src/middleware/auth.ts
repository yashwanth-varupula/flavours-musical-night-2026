import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Staff, type StaffRole } from '../models/Staff.js';
import { User } from '../models/User.js';

export interface AuthContext {
  userId: string;
  staffId: string;
  roleId: StaffRole;
  employeeCode: string;
  fullName: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      rawBody?: string;
    }
  }
}

export function signAccessToken(payload: { userId: string; staffId: string; roleId: StaffRole }): string {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export async function authenticateStaff(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    const decoded = jwt.verify(token, env.jwtSecret) as {
      userId: string;
      staffId: string;
      roleId: StaffRole;
    };

    const [user, staff] = await Promise.all([
      User.findById(decoded.userId).lean(),
      Staff.findById(decoded.staffId).lean(),
    ]);

    if (!user || !staff || !staff.isActive) {
      res.status(401).json({ error: 'Account is inactive or not authorized.' });
      return;
    }

    req.auth = {
      userId: user._id.toString(),
      staffId: staff._id.toString(),
      roleId: staff.roleId,
      employeeCode: staff.employeeCode,
      fullName: user.fullName,
      email: user.email,
    };

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired access token.' });
  }
}

export function requireRole(...allowedRoles: StaffRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.roleId)) {
      res.status(403).json({
        error: `Forbidden: requires one of [${allowedRoles.join(', ')}].`,
      });
      return;
    }
    next();
  };
}
