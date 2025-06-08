export enum PAYMENT_STATES {
    PENDING = 'Pending',
    PAID = 'Paid',
    FAILED = 'Failed',
}

export const OMISE_RATE: Record<string, number> = {
    FEE: 0.0365,
    VAT: 0.07
}