import api from "./axios";

export const plansAPI = {
    getPlans: async () => {
          const response = await api.get('/payment/tiers');
          return response.data;
    },
    initializeCheckout: async (payload) => {
          const response = await api.post('/payment/checkout-session', payload);
          return response.data;
    },
    confirmCheckout: async (payload) => {
          const response = await api.post('/payment/confirm-checkout', payload);
          return response.data;
    }
}
