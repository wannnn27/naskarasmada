import type { Request } from 'express';

export interface AuthUser {
  id: string;
  username: string;
  role: 'ADMIN' | 'OPERATOR';
  tokenVersion: number;
}

export interface RequestWithUser extends Request {
  user?: AuthUser;
}
