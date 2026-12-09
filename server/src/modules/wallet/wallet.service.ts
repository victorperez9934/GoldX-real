import { AppError } from "../../common/errors/AppError.js";
import { presentWallet } from "../../common/present.js";
import { redemptionRepository } from "../../repositories/redemption.repository.js";
import { transactionRepository } from "../../repositories/transaction.repository.js";
import { walletRepository } from "../../repositories/wallet.repository.js";
import { userRepository } from "../../repositories/user.repository.js";

export const userService = {
  async profile(userId: string) {
    const user = await userRepository.findPublicById(userId);

    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    return user;
  },

  async updateProfile(userId: string, input: { firstName?: string; lastName?: string }) {
    await this.profile(userId);
    return userRepository.updateProfile(userId, input);
  },
};

export const walletService = {
  async view(userId: string) {
    const wallet = await walletRepository.findByUserId(userId);

    if (!wallet) {
      throw new AppError(404, "WALLET_NOT_FOUND", "Wallet not found");
    }

    const locked = await redemptionRepository.sumLockedGrams(userId);
    return presentWallet(wallet, locked);
  },

  async history(userId: string, limit: number, offset: number) {
    const wallet = await walletRepository.findByUserId(userId);

    if (!wallet) {
      throw new AppError(404, "WALLET_NOT_FOUND", "Wallet not found");
    }

    const [entries, total] = await transactionRepository.history(wallet.id, limit, offset);

    return {
      total,
      limit,
      offset,
      entries: entries.map((entry) => ({
        id: entry.id,
        transactionId: entry.transactionId,
        reference: entry.transaction.reference,
        transactionType: entry.transaction.type,
        transactionStatus: entry.transaction.status,
        assetType: entry.assetType,
        debitAmount: entry.debitAmount.toFixed(18),
        creditAmount: entry.creditAmount.toFixed(18),
        description: entry.description,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  },
};
