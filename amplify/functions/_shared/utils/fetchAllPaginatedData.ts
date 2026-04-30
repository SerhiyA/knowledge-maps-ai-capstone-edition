async function fetchAllPaginatedData(
    amplifyClient: any,
    modelName: string,
    queryParams: any,
    allData: any[] = [],
    nextToken?: string,
): Promise<any[]> {
    const currentParams = {
        ...queryParams,
        limit: 1000,
        ...(nextToken && { nextToken })
    };

    const response = await amplifyClient.models[modelName].list(currentParams);
    const combinedData = [...allData, ...response.data];

    if (response.nextToken) {
        return fetchAllPaginatedData(
            amplifyClient,
            modelName,
            queryParams,
            combinedData,
            response.nextToken
        );
    }
    
    return combinedData;
}

export default fetchAllPaginatedData;