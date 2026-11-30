// An inner join applies the brand filter before PostgREST orders and limits posts.
export function calendarPosts(brandId: string, columns: string, options: string) {
  const query = new URLSearchParams(options);
  if (brandId === "all") {
    query.set("select", columns);
  } else {
    query.set("select", columns + ",social_accounts!inner(brand_id)");
    query.set("social_accounts.brand_id", "eq." + brandId);
  }
  return "marketing_posts?" + query;
}
