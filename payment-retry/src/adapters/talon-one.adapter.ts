import * as talonOne from "talon_one";
import { readConfiguration } from "../utils/config.utils";
import { createStandardizedError } from "../utils/error.utils";

class TalonOneIntegrationAdapter {
	private readonly integrationApi: talonOne.IntegrationApi;
	constructor() {
		const defaultClient = talonOne.ApiClient.instance;
		defaultClient.basePath = readConfiguration().t1.basePath;
		const api_key_v1 = defaultClient.authentications["api_key_v1"];
		api_key_v1.apiKey = readConfiguration().t1.apiKey;
		api_key_v1.apiKeyPrefix = readConfiguration().t1.prefixApiKey;
		this.integrationApi = new talonOne.IntegrationApi();
	}

	// ! Used to retrieve only closed customer sessions because the response is a snapshot effect.
	getCustomerSession(customerSessionId: string) {
		return this.integrationApi.getCustomerSession(customerSessionId);
	}

	/**
	 * Retrieves a customer session by its ID.
	 * Returns the customer session if found, otherwise returns null.
	 * @param customerSessionId - The ID of the customer session to retrieve.
	 * @returns A Promise that resolves to the CustomerSession or null.
	 */
	async getCustomerSessionById(customerSessionId: string): Promise<any | void> {
		try {
			return await this.integrationApi.getCustomerSession(customerSessionId);
		} catch (error: any) {
			throw createStandardizedError({
				statusCode: 400,
				statusMessage: `Customer Session ID: ${customerSessionId} invalid.`,
			}, 'TalonOneIntegrationAdapter.getCustomerSessionById');
		}
	}

	updateCustomerSession(
		customerSessionId: string,
		// payload: ICustomerSession,
		payload: any,
		opt?: any
	) {
		return this.integrationApi.updateCustomerSessionV2(
			customerSessionId,
			payload,
			opt
		);
	}

	mergeChanges(cartItems: any[], action: any, changes: any[]) {
		const mergedCartItems = [...cartItems]; // Start with a copy of the original cart items

		changes.forEach(change => {
			// Find index of the item with the same SKU in mergedCartItems
			const index = mergedCartItems.findIndex(item => {

				return item.sku === change.sku &&
					item.attributes.product_type === change.productType &&
					item.attributes.product_group === change.productGroup
			});

			if (index !== -1) {
				// If the SKU exists, update the quantity
				if (action === 'add_product') {
					mergedCartItems[index].quantity = mergedCartItems[index].quantity + change.quantity;
				} else {
					if (change.quantity > 0) {
						mergedCartItems[index].quantity = change.quantity;
					} else {
						mergedCartItems.splice(index, 1);
						// handle secondary remove
					}
				}
			} else {
				// If the SKU does not exist, add the new item
				mergedCartItems.push({
					sku: change.sku,
					quantity: change.quantity,
					price: change.price || 0,
					attributes: {
						product_type: change.productType,
						product_group: change.productGroup,
						...(change.addOnGroup ? { add_on_group: change.addOnGroup } : {}),
						...(change.freeGiftGroup ? { free_gift_group: change.freeGiftGroup } : {}),
					}
				});
			}
		});

		return mergedCartItems
	}

	buildCustomerSessionPayload({
		profileId = 'guest',
		state,
		couponCodes = [],
	}: {
		profileId?: string
		state?: any
		couponCodes?: string[]
	} = {}) {
		return {
			customerSession: {
				profileId,
				...(state ? { state } : {}),
				cartItems: [],
				couponCodes,
			},
			responseContent: [
				"customerSession",
				"customerProfile",
				"triggeredCampaigns",
				"coupons"
			]
		}
	}
}

export const talonOneIntegrationAdapter = new TalonOneIntegrationAdapter();
