import { useEffect, useMemo, useState } from "react";
import { storeApi } from "./services/api";

const ORDER_PROGRESS_STEPS = ["placed", "out_for_delivery", "delivered"];

const formatDateTime = (value) => {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
};

const normalizeOrderStatus = (status = "") => {
  if (status === "confirmed") return "placed";
  if (status === "shipped") return "out_for_delivery";
  return status || "placed";
};
const statusLabel = (status = "") =>
  ({
    placed: "Placed",
    out_for_delivery: "Out For Delivery",
    delivered: "Delivered",
    cancelled: "Cancelled"
  }[normalizeOrderStatus(status)] || "Placed");

const formatDeliverySummary = (order = {}) => {
  if (order.deliveryType === "scheduled") {
    return `Scheduled: ${order.scheduledFor || order.deliveryDate || "N/A"}`;
  }
  return "Instant (ASAP)";
};

const getOrderItemsTotal = (items = []) =>
  (Array.isArray(items) ? items : []).reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0);

const PRODUCT_CATEGORIES = [
  "Fresh Vegetables",
  "Fresh Fruits",
  "Dairy, Bread and Eggs",
  "Meat and Seafood",
  "Atta, Rice and Dal",
  "Masalas",
  "Oils and Ghee",
  "Cereals and Breakfast",
  "Cold Drinks and Juices",
  "Ice Creams and Frozen Desserts",
  "Chips and Namkeens",
  "Chocolates",
  "Biscuits and Cakes",
  "Tea, Coffee and Milk drinks",
  "Sauces and Spreads",
  "Sweet Corner",
  "Noodles, Pasta, Vermicelli",
  "Frozen Food",
  "Dry Fruits and Seeds Mix",
  "Paan Corner",
  "Top Picks"
];

export default function App() {
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("inventory");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [manager, setManager] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [orders, setOrders] = useState([]);
  const [riders, setRiders] = useState([]);
  const [riderCollections, setRiderCollections] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [riderForm, setRiderForm] = useState({
    name: "",
    phone: "",
    username: "",
    password: ""
  });
  const [createForm, setCreateForm] = useState({
    name: "",
    quantityLabel: "",
    stock: "",
    price: "",
    category: "Top Picks",
    description: "",
    searchKeywords: ""
  });
  const [productFile, setProductFile] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");

  const inventoryValue = useMemo(
    () =>
      inventory.reduce((sum, row) => {
        const stock = Number(row.stock || 0);
        const price = Number(row.price || 0);
        return sum + stock * price;
      }, 0),
    [inventory]
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [riderList, authProfile, inventoryRows, lowStockRows, orderRows, collectionSummary] = await Promise.all([
        storeApi("/riders"),
        storeApi("/auth/me"),
        storeApi("/inventory/matrix"),
        storeApi("/inventory/low-stock"),
        storeApi("/orders"),
        storeApi("/orders/analytics/rider-collections")
      ]);

      setRiders(riderList || []);
      setManager(authProfile.user);
      setInventory(inventoryRows.items || []);
      setLowStock(lowStockRows.items || []);
      setOrders(orderRows || []);
      setRiderCollections(collectionSummary.summary || []);
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("gcc_store_token");
    if (!token) return;
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    loadData();
  }, [ready]);

  const login = async (e) => {
    e.preventDefault();
    setStatusMsg("");
    try {
      const data = await storeApi("/auth/store-manager/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      localStorage.setItem("gcc_store_token", data.token);
      setReady(true);
      setUsername("");
      setPassword("");
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const logout = () => {
    localStorage.removeItem("gcc_store_token");
    setReady(false);
    setManager(null);
    setInventory([]);
    setOrders([]);
    setLowStock([]);
    setRiders([]);
  };

  const createAndAssignProduct = async (e) => {
    e.preventDefault();
    if (!manager?.storeId) return;
    setStatusMsg("");

    try {
      const body = new FormData();
      body.append("name", createForm.name);
      body.append("description", createForm.description || "");
      body.append("category", createForm.category || "Top Picks");
      body.append("quantityLabel", createForm.quantityLabel || "1 unit");
      body.append("unit", createForm.quantityLabel || "1 unit");
      body.append("price", String(Number(createForm.price || 0)));
      body.append("stock", String(Number(createForm.stock || 0)));
      body.append("searchKeywords", createForm.searchKeywords || "");
      if (productFile) body.append("image", productFile);

      const createdProduct = await storeApi("/products", { method: "POST", body });
      await storeApi("/inventory/assign", {
        method: "POST",
        body: JSON.stringify({
          storeId: manager.storeId,
          productId: createdProduct._id,
          stock: Number(createForm.stock || 0),
          price: Number(createForm.price || 0),
          isAvailable: Number(createForm.stock || 0) > 0
        })
      });

      setCreateForm({
        name: "",
        quantityLabel: "",
        stock: "",
        price: "",
        category: "Top Picks",
        description: "",
        searchKeywords: ""
      });
      setProductFile(null);
      setStatusMsg("New product created and added to your store");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const updateStock = async (row) => {
    const stockValue = window.prompt(`Update stock for ${row.product?.name || "item"}`, String(row.stock || 0));
    if (stockValue === null) return;
    try {
      const stock = Number(stockValue);
      if (Number.isNaN(stock) || stock < 0) throw new Error("Please enter a valid stock value");
      await storeApi(`/inventory/${row.inventoryId}/stock`, {
        method: "PATCH",
        body: JSON.stringify({
          stock,
          isAvailable: stock > 0
        })
      });
      setStatusMsg("Stock updated");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const updatePricing = async (row) => {
    const priceValue = window.prompt(`Update selling price for ${row.product?.name || "item"}`, String(row.price || 0));
    if (priceValue === null) return;

    try {
      const price = Number(priceValue);
      if (Number.isNaN(price) || price < 0) throw new Error("Please enter a valid price value");

      await storeApi(`/inventory/${row.inventoryId}/pricing`, {
        method: "PATCH",
        body: JSON.stringify({ price })
      });
      setStatusMsg("Selling price updated. Discount can be changed only by admin.");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const removeFromInventory = async (row) => {
    const confirmed = window.confirm(`Remove ${row.product?.name || "this item"} from your inventory?`);
    if (!confirmed) return;
    try {
      await storeApi(`/inventory/${row.inventoryId}`, { method: "DELETE" });
      setStatusMsg("Product removed from inventory");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const createRider = async (e) => {
    e.preventDefault();
    setStatusMsg("");
    try {
      await storeApi("/riders", {
        method: "POST",
        body: JSON.stringify(riderForm)
      });
      setRiderForm({ name: "", phone: "", username: "", password: "" });
      setStatusMsg("Rider created");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const toggleRiderActive = async (rider) => {
    try {
      await storeApi(`/riders/${rider._id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: !rider.isActive })
      });
      setStatusMsg(`Rider ${!rider.isActive ? "activated" : "deactivated"}`);
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const resetRiderPassword = async (rider) => {
    const nextPassword = window.prompt(`Set new password for ${rider.name}`);
    if (!nextPassword) return;
    try {
      await storeApi(`/riders/${rider._id}`, {
        method: "PUT",
        body: JSON.stringify({ password: nextPassword })
      });
      setStatusMsg("Rider password updated");
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const assignRider = async (orderId, riderId) => {
    if (!riderId) return;
    try {
      await storeApi(`/orders/${orderId}/assign-rider`, {
        method: "PUT",
        body: JSON.stringify({ riderId })
      });
      setStatusMsg("Rider assigned");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  if (!ready) {
    return (
      <main className="center">
        <form className="authCard" onSubmit={login}>
          <h1>Store Manager Login</h1>
          <p>Use the unique store username and password shared by admin.</p>
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" required />
          <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" type="password" required />
          <button type="submit">Login</button>
          {statusMsg ? <small className="error">{statusMsg}</small> : null}
        </form>
      </main>
    );
  }

  return (
    <main className="layout">
      <aside className="sidebar">
        <h2>Store Panel</h2>
        <p>{manager?.store?.storeName || "Store"}</p>
        <button className={activeTab === "inventory" ? "active" : ""} onClick={() => setActiveTab("inventory")}>Inventory</button>
        <button className={activeTab === "orders" ? "active" : ""} onClick={() => setActiveTab("orders")}>Orders</button>
        <button className={activeTab === "riders" ? "active" : ""} onClick={() => setActiveTab("riders")}>Riders</button>
        <button className={activeTab === "low-stock" ? "active" : ""} onClick={() => setActiveTab("low-stock")}>Low Stock</button>
        <button className="ghost" onClick={loadData}>{loading ? "Refreshing..." : "Refresh"}</button>
        <button className="danger" onClick={logout}>Logout</button>
      </aside>

      <section className="content">
        <header className="top">
          <div>
            <h1>{manager?.store?.storeName || "Store"} Operations</h1>
            <p>{manager?.store?.city}, {manager?.store?.state} ({manager?.store?.pincode})</p>
          </div>
          <div className="badge">Inventory Value: Rs {inventoryValue.toFixed(2)}</div>
        </header>

        {statusMsg ? <p className="status">{statusMsg}</p> : null}

        {activeTab === "inventory" && (
          <section className="panel">
            <h3>Create New Product For Your Store</h3>
            <form className="grid createGrid" onSubmit={createAndAssignProduct}>
              <label>
                Name
                <input
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  required
                />
              </label>
              <label>
                Quantity (For users)
                <input
                  value={createForm.quantityLabel}
                  onChange={(e) => setCreateForm({ ...createForm, quantityLabel: e.target.value })}
                  placeholder="Ex: 500 g / 1 L / 12 pcs"
                  required
                />
              </label>
              <label>
                Stock
                <input
                  type="number"
                  min="0"
                  value={createForm.stock}
                  onChange={(e) => setCreateForm({ ...createForm, stock: e.target.value })}
                  required
                />
              </label>
              <label>
                Price (Rs)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={createForm.price}
                  onChange={(e) => setCreateForm({ ...createForm, price: e.target.value })}
                  required
                />
              </label>
              <label>
                Category
                <select
                  value={createForm.category}
                  onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })}
                >
                  {PRODUCT_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </label>
              <label>
                Search keywords (comma separated)
                <input
                  value={createForm.searchKeywords}
                  onChange={(e) => setCreateForm({ ...createForm, searchKeywords: e.target.value })}
                  placeholder="milk, dairy, toned milk"
                />
              </label>
              <label className="wide">
                Description
                <input
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                />
              </label>
              <label className="wide">
                Product Image
                <input type="file" accept="image/*" onChange={(e) => setProductFile(e.target.files?.[0] || null)} />
              </label>
              <button type="submit">Create + Add Product</button>
            </form>

            <h3 className="mt">Your Inventory</h3>
            <div className="table">
              <div className="thead">
                <span>Product</span>
                <span>Store</span>
                <span>Stock</span>
                <span>Price</span>
                <span>Discount</span>
                <span>Actions</span>
              </div>
              {(inventory || []).map((row) => (
                <div className="trow" key={row.inventoryId}>
                  <span>{row.product?.name}</span>
                  <span>{row.store?.storeName}</span>
                  <span>{row.stock}</span>
                  <span>Rs {Number(row.price || 0).toFixed(2)}</span>
                  <span>{row.discount || 0}%</span>
                  <span className="actions">
                    <button type="button" onClick={() => updateStock(row)}>Stock</button>
                    <button type="button" onClick={() => updatePricing(row)}>Pricing</button>
                    <button type="button" className="danger" onClick={() => removeFromInventory(row)}>Remove</button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === "orders" && (
          <section className="panel">
            <h3>Orders For Your Store</h3>
            <div className="storeCollectionsGrid">
              {riderCollections.map((entry, idx) => (
                <article key={entry.rider?._id || `collection_${idx}`} className="storeCollectionCard">
                  <h4>{entry.rider?.name || "Rider"}</h4>
                  <p>@{entry.rider?.username || "na"} | {entry.rider?.phone || "no phone"}</p>
                  <strong>Delivered: {entry.totalDeliveredOrders} / {entry.totalAssignedOrders}</strong>
                  <small>Total Delivered Amount: Rs {Number(entry.totalDeliveredAmount || 0).toFixed(2)}</small>
                  <small>COD Collected: Rs {Number(entry.codCollectedAmount || 0).toFixed(2)}</small>
                </article>
              ))}
            </div>
            <div className="orderGrid">
              {orders.map((order) => (
                <article className="orderCard" key={order._id}>
                  <p><strong>Order:</strong> #{order._id.slice(-6)} | Rs {Number(order.total || 0).toFixed(2)}</p>
                  <p><strong>Placed:</strong> {formatDateTime(order.createdAt)}</p>
                  <p><strong>Customer:</strong> {order.user?.name || "NA"} ({order.user?.email || "no email"})</p>
                  <p><strong>Store:</strong> {order.store?.storeName || "NA"} ({order.store?.city || "NA"})</p>
                  <p><strong>Payment:</strong> {String(order.paymentMethod || "cod").toUpperCase()} ({order.paymentStatus || "pending"})</p>
                  <p><strong>Delivery:</strong> {formatDeliverySummary(order)}</p>
                  <p><strong>Address:</strong> {order.address}</p>
                  <div className="storeOrderItemsList">
                    {(order.items || []).map((item, idx) => (
                      <div className="storeOrderItemRow" key={`${order._id}_${idx}`}>
                        {item.image ? (
                          <img src={item.image} alt={item.name || "Item"} />
                        ) : (
                          <div className="storeOrderItemAvatar">{item.name?.[0] || "I"}</div>
                        )}
                        <div>
                          <strong>{item.name || "Item"}</strong>
                          <small>Qty: {item.qty || 1} | Unit: Rs {item.price || 0}</small>
                        </div>
                        <strong>Rs {(Number(item.price || 0) * Number(item.qty || 0)).toFixed(2)}</strong>
                      </div>
                    ))}
                  </div>
                  <p><strong>Items Total:</strong> Rs {getOrderItemsTotal(order.items).toFixed(2)}</p>
                  <p><strong>Rider:</strong> {order.assignedRider?.name || "Not assigned"}</p>
                  <div className="storeOrderStatusRow">
                    {ORDER_PROGRESS_STEPS.map((step) => {
                      const activeIndex = ORDER_PROGRESS_STEPS.indexOf(normalizeOrderStatus(order.status));
                      const itemIndex = ORDER_PROGRESS_STEPS.indexOf(step);
                      const label = statusLabel(step);
                      return (
                        <span key={`${order._id}_${step}`} className={itemIndex <= activeIndex ? "active" : ""}>
                          {label}
                        </span>
                      );
                    })}
                    {normalizeOrderStatus(order.status) === "cancelled" ? <span className="active">Cancelled</span> : null}
                  </div>
                  <select
                    value={order.assignedRider?._id || ""}
                    onChange={(e) => assignRider(order._id, e.target.value)}
                  >
                    <option value="">Assign Rider</option>
                    {(riders || [])
                      .filter((rider) => rider.isActive)
                      .map((rider) => (
                        <option key={`${order._id}_rider_${rider._id}`} value={rider._id}>
                          {rider.name} ({rider.phone})
                        </option>
                      ))}
                  </select>
                  <small>Note: after rider assignment, status moves to Out For Delivery automatically.</small>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === "riders" && (
          <section className="panel">
            <h3>Create Rider For Your Store</h3>
            <form className="grid" onSubmit={createRider}>
              <label>
                Rider Name
                <input
                  value={riderForm.name}
                  onChange={(e) => setRiderForm({ ...riderForm, name: e.target.value })}
                  required
                />
              </label>
              <label>
                Phone
                <input
                  value={riderForm.phone}
                  onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })}
                  placeholder="10 digit"
                  required
                />
              </label>
              <label>
                Username
                <input
                  value={riderForm.username}
                  onChange={(e) => setRiderForm({ ...riderForm, username: e.target.value })}
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  value={riderForm.password}
                  onChange={(e) => setRiderForm({ ...riderForm, password: e.target.value })}
                  required
                />
              </label>
              <button type="submit">Create Rider</button>
            </form>

            <h3 className="mt">Riders List</h3>
            <div className="table">
              <div className="thead riderHead">
                <span>Name</span>
                <span>Phone</span>
                <span>Username</span>
                <span>Status</span>
                <span>Actions</span>
              </div>
              {(riders || []).map((rider) => (
                <div className="trow riderRow" key={rider._id}>
                  <span>{rider.name}</span>
                  <span>{rider.phone}</span>
                  <span>{rider.username}</span>
                  <span>{rider.isActive ? "Active" : "Inactive"}</span>
                  <span className="actions">
                    <button type="button" onClick={() => toggleRiderActive(rider)}>
                      {rider.isActive ? "Disable" : "Enable"}
                    </button>
                    <button type="button" className="ghostBtn" onClick={() => resetRiderPassword(rider)}>
                      Reset Password
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === "low-stock" && (
          <section className="panel">
            <h3>Low Stock Alerts</h3>
            <div className="list">
              {lowStock.map((entry) => (
                <div className="item" key={entry.inventoryId}>
                  <strong>{entry.product?.name}</strong>
                  <span>Current: {entry.stock}</span>
                  <span>Threshold: {entry.lowStockThreshold}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
