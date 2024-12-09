// server/adapters/me/ct-me-order-client.ts

import type {
  ApiRoot,
  Order,
  Cart,
  OrderFromCartDraft,
  PaymentDraft,
  Payment,
} from '@commercetools/platform-sdk';
import { createApiBuilderFromCtpClient } from '@commercetools/platform-sdk';
import { ClientBuilder } from '@commercetools/sdk-client-v2';
import { createAuthMiddlewareWithExistingToken } from '@commercetools/sdk-middleware-auth';
import { createHttpMiddleware } from '@commercetools/sdk-middleware-http';
import { readConfiguration } from '../../utils/config.utils';

export default class CommercetoolsMeOrderClient {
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
   * Creates a new Order from a Cart.
   * @param cart - The Cart object to convert into an Order.
   */
  public async createOrderFromCart(cart: Cart): Promise<Order> {
    const orderDraft: OrderFromCartDraft = {
      version: cart.version,
      cart: {
        typeId: 'cart',
        id: cart.id,
      },
    };

    try {
      const response = await this.apiRoot
        .withProjectKey({ projectKey: this.projectKey })
        .orders()
        .post({ body: orderDraft })
        .execute();

      return response.body;
    } catch (error) {
      console.error('Error creating order from cart:', error);
      throw error;
    }
  }

  /**
   * Retrieves an Order by its ID.
   * @param orderId - The ID of the Order to fetch.
   */
  public async getOrder(orderId: string): Promise<Order> {
    try {
      const response = await this.apiRoot
        .withProjectKey({ projectKey: this.projectKey })
        .orders()
        .withId({ ID: orderId })
        .get({
          queryArgs: {
            expand: ['cart', 'state', 'paymentInfo.payments[*]'],
          },
        })
        .execute();

      return response.body;
    } catch (error) {
      console.error('Error fetching order:', error);
      throw error;
    }
  }

  /**
   * Creates a new Payment for an Order.
   * @param order - The Order to which the Payment will be added.
   * @param paymentDraft - The PaymentDraft object to create the Payment.
   */
  public async createPaymentForOrder(
    order: Order,
    paymentDraft: PaymentDraft
  ): Promise<Order> {
    try {
      // Step 1: Create a Payment
      const paymentResponse = await this.apiRoot
        .withProjectKey({ projectKey: this.projectKey })
        .payments()
        .post({ body: paymentDraft })
        .execute();

      const payment = paymentResponse.body;

      console.log('Payment created:', payment);

      // Step 2: Update the Order with the new Payment
      const updateResponse = await this.apiRoot
        .withProjectKey({ projectKey: this.projectKey })
        .orders()
        .withId({ ID: order.id })
        .post({
          body: {
            version: order.version,
            actions: [
              {
                action: 'addPayment',
                payment: {
                  typeId: 'payment',
                  id: payment.id,
                },
              },
            ],
          },
        })
        .execute();

      console.log('Order updated with payment:', updateResponse.body);

      return updateResponse.body;
    } catch (error) {
      console.error('Error creating payment for order:', error);
      throw error;
    }
  }

}
