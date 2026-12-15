jest.mock("../product-review-invitations", () => ({
 reviewInvitationsEnabled: () => true,
 findDeliveredReviewItem: jest.fn(), hasProductReview: jest.fn(), createReviewInvitation: jest.fn(),
}));
import { GET } from "../../api/store/custom/orders/[id]/review-links/route";
import { findDeliveredReviewItem, hasProductReview, createReviewInvitation } from "../product-review-invitations";
function context(data: unknown[]) {
 const graph = jest.fn().mockResolvedValue({ data });
 const req: any = { params: { id: "order_test" }, auth_context: { actor_id: "cus_owner" }, scope: { resolve: () => ({ graph }) } };
 const res: any = { setHeader: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn() };
 return { req, res, graph };
}
beforeEach(() => jest.clearAllMocks());
it("scopes the order to the authenticated customer and rejects missing ownership", async () => {
 const {req,res,graph}=context([]); await GET(req,res);
 expect(graph).toHaveBeenCalledWith(expect.objectContaining({filters:{id:"order_test",customer_id:"cus_owner"}}));
 expect(res.status).toHaveBeenCalledWith(404);
 expect(createReviewInvitation).not.toHaveBeenCalled();
});
it("issues links only for delivered and unreviewed items", async () => {
 const {req,res}=context([{id:"order_test",items:[{id:"ordli_waiting"},{id:"ordli_used"},{id:"ordli_ready"}]}]);
 (findDeliveredReviewItem as jest.Mock).mockResolvedValueOnce(null).mockResolvedValue({title:"Candle"});
 (hasProductReview as jest.Mock).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
 (createReviewInvitation as jest.Mock).mockReturnValue({token:"signed-token"});
 await GET(req,res);
 expect(createReviewInvitation).toHaveBeenCalledTimes(1);
 expect(createReviewInvitation).toHaveBeenCalledWith({order_id:"order_test",order_line_item_id:"ordli_ready"});
 expect(res.json).toHaveBeenCalledWith({links:[{title:"Candle",url:expect.stringContaining("/reviews#signed-token")}]});
});
