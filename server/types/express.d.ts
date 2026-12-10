export {};

declare global {
  namespace Express {
    interface Request {
      userContext?: {
        userId: string;
        userName?: string;
        roles?: string[];
      };
      __platform_data__?: Record<string, unknown>;
    }
  }
}
