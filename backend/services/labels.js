// User-facing labels. Internal state names never reach users.
exports.LISTING = { pending_review: 'Pending Review', under_review: 'Under Review', approved: 'Approved', rejected: 'Rejected', paid: 'Paid' };
exports.WITHDRAWAL = { pending: 'Pending', processing: 'Processing', approved: 'Approved', rejected: 'Rejected', paid: 'Paid' };
exports.TXN = { listing_earning: 'Listing earning', referral_reward: 'Referral reward', withdrawal: 'Withdrawal', withdrawal_refund: 'Withdrawal refund', admin_credit: 'Balance adjustment (credit)', admin_debit: 'Balance adjustment (debit)' };
exports.TXN_STATUS = { pending: 'Pending', completed: 'Completed', failed: 'Failed', reversed: 'Reversed' };
