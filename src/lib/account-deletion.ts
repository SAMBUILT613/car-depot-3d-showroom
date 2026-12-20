import { prisma } from "@/lib/db";

export const DELETED_MEMBER_NAME = "Deleted user";
const ARCHIVABLE_STATUSES = ["PENDING_REVIEW", "CHANGES_REQUESTED", "PUBLISHED", "REJECTED"];

/**
 * Removes a member's personal data. The user row itself is kept (with every personal field cleared)
 * because listings, messages, media and moderation records point at it. Safe to run more than once.
 */
export async function anonymizeMember(userId: string, clerkId: string) {
  await prisma.$transaction(async (tx) => {
    const listings = await tx.listing.findMany({
      where: { sellerUserId: userId, status: { in: ARCHIVABLE_STATUSES } },
      select: { id: true, status: true },
    });
    if (listings.length > 0) {
      await tx.listing.updateMany({ where: { id: { in: listings.map((listing) => listing.id) } }, data: { status: "ARCHIVED" } });
      await tx.listingStatusHistory.createMany({
        data: listings.map((listing) => ({
          listingId: listing.id,
          fromStatus: listing.status,
          toStatus: "ARCHIVED",
          actorClerkId: clerkId,
          reason: "Account deleted by the member",
          metadata: { source: "account-deletion" },
        })),
      });
    }
    await tx.listing.updateMany({
      where: { sellerUserId: userId },
      data: { sellerName: DELETED_MEMBER_NAME, sellerPhone: "", sellerEmail: null },
    });
    await tx.propertyManagementService.updateMany({ where: { providerUserId: userId }, data: { status: "ARCHIVED" } });

    await tx.savedListing.deleteMany({ where: { userId } });
    await tx.savedSearch.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.userBlock.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
    await tx.propertyRequest.deleteMany({ where: { userId } });
    await tx.sellerProfile.deleteMany({ where: { userId } });
    await tx.professionalProfile.deleteMany({ where: { userId } });

    await tx.message.updateMany({ where: { senderUserId: userId }, data: { senderName: DELETED_MEMBER_NAME } });
    await tx.enquiry.updateMany({ where: { senderUserId: userId }, data: { name: DELETED_MEMBER_NAME, email: null, phone: null } });

    await tx.user.update({
      where: { id: userId },
      data: {
        email: null,
        emailNormalized: null,
        emailVerified: false,
        displayName: DELETED_MEMBER_NAME,
        firstName: null,
        lastName: null,
        phone: null,
        avatarUrl: null,
        status: "DELETED",
      },
    });
  });
}
