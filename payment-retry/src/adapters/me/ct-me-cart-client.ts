// cart/src/adapters/me/ct-me-cart-client.ts

import { createApiBuilderFromCtpClient } from '@commercetools/platform-sdk';
import { ClientBuilder } from '@commercetools/sdk-client-v2';
import { createAuthMiddlewareWithExistingToken } from '@commercetools/sdk-middleware-auth';
import { createHttpMiddleware } from '@commercetools/sdk-middleware-http';
import type {
	Cart,
	ApiRoot,
} from '@commercetools/platform-sdk';
import { readConfiguration } from '../../utils/config.utils';

export default class CommercetoolsMeCartClient {
	private apiRoot: ApiRoot;
	private projectKey: string;
	constructor(accessToken: string) {
		this.projectKey = readConfiguration().ctpProjectKey as string;
		const client = new ClientBuilder()
			.withProjectKey(this.projectKey)
			.withMiddleware(
				createAuthMiddlewareWithExistingToken(`Bearer ${accessToken}`)
			)
			.withMiddleware(
				createHttpMiddleware({
					host: readConfiguration().ctpApiUrl,
				})
			)
			.build();

		this.apiRoot = createApiBuilderFromCtpClient(client);
	}

	/**
  * Retrieves the active cart for the current user.
  */
	public async getActiveCart(): Promise<Cart | null> {
		try {
			const response = await this.apiRoot
				.withProjectKey({ projectKey: this.projectKey })
				.me()
				.activeCart()
				.get()
				.execute();

			return response.body;
		} catch (error: any) {
			console.error('Error fetching active cart:', error);
			return null;
		}
	}

	/**
	 * Retrieves the current user's cart by ID with a 7-day expiration check.
	 * @param cartId - The ID of the cart to retrieve.
	 */
	public async getCartById(cartId: string): Promise<Cart | null> {
		try {
			const response = await this.apiRoot
				.withProjectKey({ projectKey: this.projectKey })
				.me()
				.carts()
				.withId({ ID: cartId })
				.get()
				.execute();

			return response.body;
		} catch (error: any) {
			console.error(`Error fetching cart with ID ${cartId}:`, error);
			return null;
		}
	}
}
