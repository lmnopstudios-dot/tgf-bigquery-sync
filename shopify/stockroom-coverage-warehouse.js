// A single BigQuery statement gives all three feeds the same read snapshot.
// Only the caller sees order/line identifiers; none are written to coverage.
export function warehouseSnapshotSql(project){
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project))throw Error('INVALID_PROJECT');
 return `WITH loc AS (
 SELECT * FROM \`${project}.shopify_data.order_locations\` t WHERE created_at IS NOT NULL
 QUALIFY ROW_NUMBER() OVER(PARTITION BY order_id ORDER BY synced_at DESC,TO_JSON_STRING(t) DESC)=1
), day_loc AS (SELECT * FROM loc WHERE DATE(created_at,'Europe/London')=@day),
 ids AS (SELECT order_id FROM day_loc UNION DISTINCT SELECT id FROM UNNEST(@source_ids) id),
 cust AS (SELECT * FROM \`${project}.shopify_data.order_customers\` t WHERE order_id IN (SELECT order_id FROM ids)
 QUALIFY ROW_NUMBER() OVER(PARTITION BY order_id ORDER BY synced_at DESC,TO_JSON_STRING(t) DESC)=1),
 lines AS (SELECT * FROM \`${project}.shopify_data.order_line_items\` t WHERE order_id IN (SELECT order_id FROM ids) AND line_item_id IS NOT NULL
 QUALIFY ROW_NUMBER() OVER(PARTITION BY order_id,line_item_id ORDER BY synced_at DESC,TO_JSON_STRING(t) DESC)=1)
 SELECT
 ARRAY(SELECT AS STRUCT order_id AS orderId,COALESCE(source_app_id,'') AS appId,LOWER(TRIM(COALESCE(order_source,''))) AS channel,retail_location_id AS locationId FROM day_loc ORDER BY order_id) locations,
 ARRAY(SELECT AS STRUCT order_id AS orderId,UPPER(display_financial_status) AS status,cancelled_at IS NOT NULL AS cancelled,COALESCE(source_app_id,'') AS appId FROM cust ORDER BY order_id) customers,
 ARRAY(SELECT AS STRUCT order_id AS orderId,line_item_id AS id,product_id AS productId,variant_id AS variantId,current_quantity AS quantity,requires_shipping AS shipping,COALESCE(is_gift_card,FALSE) AS giftCard,
 ARRAY(SELECT DISTINCT TRIM(JSON_VALUE(a,'$.value')) FROM UNNEST(IFNULL(JSON_QUERY_ARRAY(SAFE.PARSE_JSON(custom_attributes_json)),[])) a WHERE JSON_VALUE(a,'$.key')='Eye Ring Setting' AND NULLIF(TRIM(JSON_VALUE(a,'$.value')),'') IS NOT NULL ORDER BY 1) settings FROM lines ORDER BY order_id,line_item_id) lines,
 (SELECT MAX(synced_at) FROM \`${project}.shopify_data.order_locations\`) location_sync,
 (SELECT MAX(synced_at) FROM \`${project}.shopify_data.order_customers\`) customer_sync,
 (SELECT MAX(synced_at) FROM \`${project}.shopify_data.order_line_items\`) line_sync`;
}
const unwrap=v=>v&&typeof v==='object'&&typeof v.value==='string'?v.value:v;
export async function readWarehouseDay({bigquery,project,location,day,sourceIds}){
 if(!/^\d{4}-\d\d-\d\d$/.test(day)||!Array.isArray(sourceIds)||sourceIds.some(id=>!/^gid:\/\/shopify\/Order\/\d+$/.test(id)))throw Error('INVALID_INPUT');
 const [rows]=await bigquery.query({query:warehouseSnapshotSql(project),location,params:{day,source_ids:sourceIds},types:{day:'DATE',source_ids:['STRING']},maximumBytesBilled:'5000000000',useLegacySql:false});
 if(!Array.isArray(rows)||rows.length!==1)throw Error('INVALID_WAREHOUSE_SNAPSHOT');
 const row=rows[0];if(!Array.isArray(row.locations)||!Array.isArray(row.customers)||!Array.isArray(row.lines))throw Error('INVALID_WAREHOUSE_SNAPSHOT');
 return {locations:row.locations,customers:row.customers,lines:row.lines.map(l=>({...l,quantity:typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)?Number(l.quantity):l.quantity})),feedSync:{order_locations:unwrap(row.location_sync),order_customers:unwrap(row.customer_sync),order_line_items:unwrap(row.line_sync)}};
}
