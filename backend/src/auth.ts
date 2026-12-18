import {
  CanActivate, Controller, ExecutionContext, Get, Injectable,
  Req, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request } from 'express';

const roles = ['viewer', 'operator', 'admin'] as const;
type Role = typeof roles[number];
export const Access = (role: Role | 'public') => SetMetadata('matrix.access', role);
const clientId = 'access-matrix-frontend';
const audience = 'access-matrix-backend';
type User = { id: string; name: string; role: Role };
type AuthRequest = Request & { user?: User };

@Injectable()
export class Identity {
  readonly config: { url: string; realm: string; clientId: string };
  private readonly issuer: string;
  private readonly keys: ReturnType<typeof createRemoteJWKSet>;

  constructor() {
    if (!process.env.KEYCLOAK_URL) throw new Error('Задайте KEYCLOAK_URL и KEYCLOAK_REALM');
    const url = new URL(process.env.KEYCLOAK_URL);
    const realm = process.env.KEYCLOAK_REALM ?? '';
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
        url.username || url.password || url.search || url.hash ||
        !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(realm) ||
        process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
      throw new Error('Проверьте KEYCLOAK_URL, KEYCLOAK_REALM и проверку TLS');
    }
    this.config = { url: url.href.replace(/\/$/, ''), realm, clientId };
    this.issuer = this.config.url + '/realms/' + realm;
    this.keys = createRemoteJWKSet(new URL(this.issuer + '/protocol/openid-connect/certs'));
  }

  async verify(token: string): Promise<User | undefined> {
    const { payload } = await jwtVerify(token, this.keys, {
      issuer: this.issuer, audience, algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub'],
    });
    if (payload.azp !== clientId || payload.typ !== 'Bearer' ||
        typeof payload.sub !== 'string' || !payload.sub) throw new UnauthorizedException();
    const resources = payload.resource_access as Record<string, { roles?: unknown }> | undefined;
    const assigned = resources?.[audience]?.roles;
    if (!Array.isArray(assigned)) return;
    const role = roles.findLast((r) => assigned.includes(r));
    if (!role) return;
    const name = [payload.name, payload.preferred_username].find(
      (value): value is string => typeof value === 'string' && !!value.trim(),
    );
    return { id: payload.sub, name: name || payload.sub, role };
  }
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly identity: Identity) {}

  async canActivate(ctx: ExecutionContext) {
    const required = this.reflector.get<Role | 'public'>('matrix.access', ctx.getHandler()) ?? 'admin';
    if (required === 'public') return true;
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException();
    try {
      req.user = await this.identity.verify(token);
    } catch {
      throw new UnauthorizedException('Токен недействителен или истёк');
    }
    return !!req.user && roles.indexOf(req.user.role) >= roles.indexOf(required);
  }
}

@Controller('api/auth')
export class AuthController {
  constructor(private readonly identity: Identity) {}

  @Get('config')
  @Access('public')
  config() { return this.identity.config; }

  @Get('me')
  @Access('viewer')
  me(@Req() req: AuthRequest) { return req.user; }
}
