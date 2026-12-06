import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { LoginDto, RegisterDto } from './auth.schemas.js';
import { hashPassword, verifyPassword } from './password.js';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

// Used when the email is unknown, so login takes the same time either way.
const DUMMY_HASH =
  'scrypt$131072$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(
    dto: RegisterDto,
  ): Promise<{ user: PublicUser; accessToken: string }> {
    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          name: dto.name,
          passwordHash: await hashPassword(dto.password),
        },
      });
      return {
        user: this.toPublic(user),
        accessToken: await this.sign(user.id, user.email),
      };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw e;
    }
  }

  async login(
    dto: LoginDto,
  ): Promise<{ user: PublicUser; accessToken: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    const ok = await verifyPassword(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !ok)
      throw new UnauthorizedException('Invalid email or password');
    return {
      user: this.toPublic(user),
      accessToken: await this.sign(user.id, user.email),
    };
  }

  async me(userId: bigint): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return this.toPublic(user);
  }

  private sign(id: bigint, email: string): Promise<string> {
    return this.jwt.signAsync({ sub: id.toString(), email });
  }

  private toPublic(u: { id: bigint; email: string; name: string }): PublicUser {
    return { id: u.id.toString(), email: u.email, name: u.name };
  }
}
