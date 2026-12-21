/** A requisition must be reviewed by someone other than its requester. */
export function canReviewProcurementRequisition(requestedById: string, reviewerId: string): boolean {
  return Boolean(requestedById && reviewerId && requestedById !== reviewerId);
}
