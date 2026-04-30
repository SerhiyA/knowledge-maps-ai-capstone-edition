async function fetchAllPaginatedData(
    amplifyClient: any,
    modelName: string,
    queryParams: any,
    allData: any[] = [],
    nextToken?: string,
    selectionSet?: string[]
): Promise<any[]> {
    const currentParams = {
        ...queryParams,
        limit: 1000,
        ...(nextToken && { nextToken }),
        ...(selectionSet && { selectionSet })
    };

    const response = await amplifyClient.models[modelName].list(currentParams);
    const combinedData = [...allData, ...response.data];

    if (response.nextToken) {
        return fetchAllPaginatedData(
            amplifyClient,
            modelName,
            queryParams,
            combinedData,
            response.nextToken,
            selectionSet
        );
    }
    
    return combinedData;
}

export {fetchAllPaginatedData};