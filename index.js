const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

require("dotenv").config();

const app = express();
const port = process.env.PORT || 5000;

// =================== CORS CONFIG ===================
const corsOptions = {
  origin: ["http://localhost:5173"], // frontend URL
  credentials: true,
};
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

// =================== JWT VERIFY MIDDLEWARE ===================
const verifyToken = (req, res, next) => {
  const token = req.cookies?.token;
  if (!token) return res.status(401).send({ message: "Unauthorized access" });

  jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
    if (err) return res.status(401).send({ message: "Unauthorized access" });
    req.user = decoded;
    next();
  });
};

// =================== MONGO CONNECTION ===================
const uri = process.env.MONGO_URI;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// =================== MAIN FUNCTION ===================
async function run() {
  try {
    const db = client.db("mkNetwork");
    const customersCollection = db.collection("clients");
    // const plansCollection = db.collection("plans");
    // const ticketsCollection = db.collection("tickets");
    // const billingCollection = db.collection("billing");

    // ===== JWT Login Route =====
    app.post("/jwt", async (req, res) => {
      const { email } = req.body;
      const token = jwt.sign({ email }, process.env.ACCESS_TOKEN_SECRET, {
        expiresIn: "365d",
      });

      res
        .cookie("token", token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
        })
        .send({ success: true });
    });

    // ===== JWT Logout =====
    app.get("/logout", (req, res) => {
      res
        .clearCookie("token", {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
        })
        .send({ success: true });
    });

    // signup route
    app.post("/auth/signup", async (req, res) => {
      try {
        const { name, email, password } = req.body;
        const usersCollection = client.db("mkNetwork").collection("users");

        // check if user already exists
        const existingUser = await usersCollection.findOne({ email });
        if (existingUser) {
          return res.status(400).json({ message: "User already exists" });
        }

        // insert new user
        const newUser = {
          name,
          email,
          password, // ⚠️ for now plain text — later we can hash it
          createdAt: new Date(),
        };

        await usersCollection.insertOne(newUser);
        res.status(201).json({ message: "User registered successfully" });
      } catch (err) {
        res.status(500).json({ message: err.message });
      }
    });

    // login route
    app.post("/auth/login", async (req, res) => {
      try {
        const { email, password } = req.body;
        const usersCollection = client.db("mkNetwork").collection("users");

        const user = await usersCollection.findOne({ email });
        if (!user) return res.status(404).json({ message: "User not found" });

        if (user.password !== password)
          return res.status(401).json({ message: "Invalid credentials" });

        // generate token
        const token = jwt.sign({ email }, process.env.ACCESS_TOKEN_SECRET, {
          expiresIn: "365d",
        });

        // save token in cookie
        res
          .cookie("token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
          })
          .json({ success: true, user });
      } catch (err) {
        res.status(500).json({ message: err.message });
      }
    });

    // POST /clients - add new client
    // Add this inside run() or after client.connect()
    // POST /clients - add new client (requires login)
    app.post("/clients", verifyToken, async (req, res) => {
      try {
        const clientsCollection = client.db("mkNetwork").collection("clients");
        const clientData = req.body;

        if (
          !clientData.name ||
          !clientData.phone ||
          !clientData.package ||
          !clientData.price ||
          !clientData.startMonth
        ) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        const result = await clientsCollection.insertOne({
          ...clientData,
          payments: [], // initialize empty month-wise payments
          createdBy: req.user.email, // track who added it
          createdAt: new Date(),
        });

        res.status(201).json({ success: true, clientId: result.insertedId });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error" });
      }
    });

    // GET /clients - optional: fetch all clients
    app.get("/clients", verifyToken, async (req, res) => {
      try {
        const db = client.db("mkNetwork");
        const clientsCollection = db.collection("clients");

        const clients = await clientsCollection.find().toArray();
        res.json(clients);
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error" });
      }
    });

    app.delete("/clients/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        console.log(id);
        const clientsCollection = client.db("mkNetwork").collection("clients");

        const result = await clientsCollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (result.deletedCount === 0) {
          return res.status(404).json({ message: "Customer not found" });
        }

        res.status(200).json({ message: "Customer deleted successfully" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error" });
      }
    });

    // UPDATE /clients/:id

    app.put("/clients/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const updateData = req.body;

        // Validate required fields if needed
        if (
          !updateData.name ||
          !updateData.phone ||
          !updateData.package ||
          !updateData.price ||
          !updateData.startMonth
        ) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        const clientsCollection = client.db("mkNetwork").collection("clients");

        const result = await clientsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { ...updateData, updatedAt: new Date() } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "Customer not found" });
        }

        res.status(200).json({ message: "Customer updated successfully" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error" });
      }
    });

    app.patch("/clients/:id", verifyToken, async (req, res) => {
      const { id } = req.params;
      const { status } = req.body;
      try {
        await client
          .db("mkNetwork")
          .collection("clients")
          .updateOne({ _id: new ObjectId(id) }, { $set: { status } });
        res.send({ success: true });
      } catch (err) {
        res.status(500).json({ message: err.message });
      }
    });

    app.patch("/clients/:id/payments", verifyToken, async (req, res) => {
      const { id } = req.params;
      const { month, paid } = req.body;

      try {
        const clientsCollection = client.db("mkNetwork").collection("clients");
        await clientsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $push: { payments: { month, paid } } }
        );
        res.send({ success: true });
      } catch (err) {
        res.status(500).json({ message: err.message });
      }
    });
    

    app.get("/clients/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;

        // Validate ID
        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ message: "Invalid client ID" });
        }

        const clientsCollection = client.db("mkNetwork").collection("clients");

        const clientData = await clientsCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!clientData) {
          return res.status(404).json({ message: "Client not found" });
        }

        res.status(200).json(clientData);
      } catch (err) {
        console.error("Error fetching client details:", err);
        res.status(500).json({ message: "Server error" });
      }
    });

    console.log("✅ Connected to MongoDB successfully!");
  } catch (err) {
    console.error("❌ Database connection error:", err);
  }
}

run();

// =================== BASE ROUTE ===================
app.get("/", (req, res) => {
  res.send("🚀 MK Network Server is running...");
});

app.listen(port, () => console.log(`✅ Server running on port ${port}`));
