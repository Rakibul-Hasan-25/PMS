
export {};

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        id: string;
        name: string;
        email: string;
      };

      authSession?: {
        id: string;
        expiresAt: Date;
      };
    }
  }
}
