import { fetchAuthSession } from "aws-amplify/auth";

// Helper function to get current user ID
export const getCurrentUserId = async (): Promise<string> => {
    try {
        const session = await fetchAuthSession();

        // The user ID is available in the session tokens
        const userId = session.tokens?.accessToken?.payload?.sub;

        if (!userId) {
            throw new Error('Unable to get current user ID');
        }

        return userId;
    } catch (error) {
        console.error('Error getting current user ID:', error);
        throw new Error('User not authenticated or unable to get user ID');
    }
};