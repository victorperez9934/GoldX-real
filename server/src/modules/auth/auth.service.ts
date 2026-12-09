import bcrypt from "bcrypt";
import { env } from "../../config/env.js";
import { AppError } from "../../common/errors/AppError.js";
import { zero } from "../../common/money.js";
import { rethrowAsAppError } from "../../common/prismaErrors.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { signAccessToken } from "../../lib/token.js";
import { kycRepository } from "../../repositories/kyc.repository.js";
import { sessionRepository } from "../../repositories/session.repository.js";
import { userRepository } from "../../repositories/user.repository.js";
import { walletRepository } from "../../repositories/wallet.repository.js";
import { assertPasswordAcceptable } from "./passwordPolicy.js";

const dummyPasswordHash = bcrypt.hashSync("goldx-timing-placeholder", env.BCRYPT_SALT_ROUNDS);

export const authService = {
  async register(input: { email: string; password: string; firstName: string; lastName: string }) {
    assertPasswordAcceptable(input.password);
    const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);

    try {
      return await runInTransaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            firstName: input.firstName,
            lastName: input.lastName,
            role: "CUSTOMER",
            status: "ACTIVE",
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        await kycRepository.create({ userId: user.id, verificationMethod: "SIMULATED_DOCUMENT" }, tx);
        await walletRepository.create(
          {
            userId: user.id,
            address: `gldx:${user.id}`,
            goldBalance: zero(),
            paymentBalance: zero(),
            currency: "USD",
          },
          tx,
        );

        const issued = signAccessToken(user);
        await sessionRepository.create({ userId: user.id, jti: issued.jti, expiresAt: issued.expiresAt }, tx);

        return {
          accessToken: issued.token,
          tokenType: "Bearer" as const,
          expiresAt: issued.expiresAt.toISOString(),
          user,
        };
      });
    } catch (error) {
      rethrowAsAppError(error);
    }
  },

  async login(input: { email: string; password: string }) {
    const user = await userRepository.findForLogin(input.email);
    const passwordMatches = await bcrypt.compare(input.password, user?.passwordHash ?? dummyPasswordHash);

    if (!user || !passwordMatches) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
    }

    if (user.status !== "ACTIVE") {
      throw new AppError(403, "ACCOUNT_INACTIVE", "This account cannot sign in");
    }

    const issued = signAccessToken(user);
    await sessionRepository.create({ userId: user.id, jti: issued.jti, expiresAt: issued.expiresAt });

    return {
      accessToken: issued.token,
      tokenType: "Bearer" as const,
      expiresAt: issued.expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    };
  },

  async logout(jti: string) {
    await sessionRepository.revoke(jti);
  },

  async me(userId: string) {
    const user = await userRepository.findPublicById(userId);

    if (!user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
    }

    return user;
  },
};
