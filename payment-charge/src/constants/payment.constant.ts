export enum PAYMENT_STATES {
    PENDING = 'Pending',
    PAID = 'Paid',
    FAILED = 'Failed',
}

export const OMISE_FEE: Record<string, number> = {
  truemoney: 0.012,
  tmnPayNextExtra: 0.012,
  ccw: 0.0195,
  promptpay: 0.012,
  installment_wlb_scb: 0.017,
  installment_wlb_kbank: 0.017,
  installment_wlb_ktc: 0.017,
  installment_wlb_ttb: 0.017,
  installment_wlb_uob: 0.017,
  installment_wlb_kcc: 0.019,
  installment_wlb_bbl: 0.019,
  installment_wlb_first_choice: 0.019
}

export const OMISE_VAT: number = 0.07

export const INSTALLMENT_INTEREST_RATES: Record<string, Record<number, number>> = {
  installment_wlb_scb: {
    6: 0.0055,
    10: 0.0035
  },
  installment_wlb_kbank: {
    6: 0.006,
    10: 0.0048
  },
  installment_wlb_ktc: {
    6: 0.0053,
    10: 0.0055
  },
  installment_wlb_ttb: {
    6: 0.004,
    10: 0.0027
  },
  installment_wlb_uob: {
    10: 0.0027
  },
  installment_wlb_kcc: {
    6: 0.0045,
    10: 0.0033
  },
  installment_wlb_bbl: {
    6: 0.003,
    10: 0.003
  },
  installment_wlb_first_choice: {
    6: 0.005,
    10: 0.0045,
    15: 0.0043,
    24: 0.004
  }
};
