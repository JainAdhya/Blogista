const express = require("express");
const { v4: uuidv4 } = require("uuid");
const cookieparser = require("cookie-parser");
const multer = require("multer");
const mongoose = require("mongoose");
const path = require("path");
const jwt = require("jsonwebtoken");
const fs = require("fs");
const bodyParser = require("body-parser");

const secret = "AdhyaJain3104!!";

function getUser(token) {
  if (!token) {
    return null;
  }
  try {
    return jwt.verify(token, secret);
  } catch (err) {
    console.error(`JWT verification error: ${err.message}`);
    return null;
  }
}

function setUser(user) {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
    },
    secret
  );
}

// Ensure the directory exists before saving files
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const dir = path.resolve(`./public/uploads/${req.user.id}`);
    fs.mkdirSync(dir, { recursive: true });
    return cb(null, dir);
  },
  filename: function (req, file, cb) {
    console.log(file);
    return cb(null, `${req.user.id}-${file.originalname}`);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB limit
});

mongoose
  .connect("mongodb://localhost:27017/Blogista")
  .then(() => {
    console.log("Connected to database");
  })
  .catch((err) => {
    console.log(err);
  });

const Schema = mongoose.Schema;

const userSchema = new Schema({
  username: {
    type: String,
    required: true,
    unique: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
  },
  password: {
    type: String,
    required: true,
  },
  profile_image: {
    type: String,
    default: "/images/download (1).jpeg",
  },
  followers: {
    type: Number,
    default: 0,
  },
  writersNote: {
    type: String,
  },
  numberOfBlogs: {
    type: Number,
    default: 0,
  },
  bookmarks: [
    {
      type: Schema.Types.ObjectId,
      ref: "Blog",
    },
  ],
  follow_id: [
    {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
  ],
});

const User = mongoose.model("User", userSchema);

const BlogSchema = new Schema({
  blog_title: {
    type: String,
    required: true,
  },
  cover_image: {
    type: String,
    required: true,
  },
  date: {
    type: Date,
    default: Date.now,
  },
  inner_html: {
    type: String,
    default: null,
  },
  category: {
    type: String,
    required: true,
  },
  likes: {
    type: Number,
    default: 0,
  },
  author: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  comments: [
    {
      commenter: {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
      comment_body: String,
      comment_date: {
        type: Date,
        default: Date.now,
      },
    },
  ],
});

const Blog = mongoose.model("Blog", BlogSchema);

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "./views"));

app.use(express.json());
app.use(express.urlencoded({ extended: false, limit: "50mb" }));

app.use(bodyParser.json({ limit: "50mb" }));
app.use(bodyParser.urlencoded({ extended: true, limit: "50mb" }));

app.use(cookieparser());
app.use(express.static("public"));

async function restrictToLoginUser(req, res, next) {
  const uuid = req.cookies.uuid;
  console.log(`UUID from cookies: ${uuid}`);

  if (!uuid) {
    console.log("No UUID found in cookies, redirecting to /signup");
    return res.redirect("/signup");
  }

  const user = getUser(uuid);
  console.log(`User retrieved from token: ${user ? user.email : null}`);

  if (!user) {
    console.log("Invalid token, redirecting to /signup");
    return res.redirect("/signup");
  }

  req.user = user;
  next();
}

async function getUserId(req, res, next) {
  const uuid = req.cookies.uuid;

  if (!uuid) {
    req.user = null; // Use null instead of a string
  } else {
    const user = getUser(uuid);

    if (!user) {
      req.user = null; // Use null instead of a string
    } else {
      req.user = user;
    }
  }

  next();
}

app.get("/signup", (req, res) => {
  return res.render("signup");
});

app.get("/login", (req, res) => {
  const { msg } = req.query;
  return res.render("login", { msg });
});

app.post("/signup", async (req, res) => {
  const { username, email, password, writers_note } = req.body;
  if (!username || !email || !password || !writers_note) {
    return res.redirect("/signup?msg=Details are required");
  }
  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.redirect("/login?msg=This user already exists");
    }

    const user = await User.create({
      username,
      email,
      password,
      writersNote: writers_note,
    });

    const token = setUser(user);
    console.log(`Generated token: ${token}`);
    res.cookie("uuid", token, { httpOnly: true });
    console.log("Token set in cookies");
    return res.redirect("/login");
  } catch (error) {
    console.error(`Error in /signup endpoint: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ msg: "Details are required" });
  }
  try {
    const user = await User.findOne({ email, password });
    if (!user) {
      return res.redirect("/login?msg=Incorrect Credentials");
    }

    const token = setUser(user);
    res.cookie("uuid", token, { httpOnly: true });
    return res.redirect("/");
  } catch (error) {
    console.error(`Error in /login endpoint: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.get("/", getUserId, async (req, res) => {
  if (!req.user) {
    return res.redirect("/signup");
  }
  const topAuthors = await User.find().sort({ followers: -1 }).limit(3);
  const topBlogs = await Blog.find().sort({ likes: -1 }).limit(4);
  return res.render("home", {
    id: req.user.id,
    author: topAuthors,
    blogs: topBlogs,
  });
});

app.get("/about", (req, res) => {
  return res.render("about");
});

app.get("/blog_form/:id", restrictToLoginUser, (req, res) => {
  return res.render("blogsForm", {
    id: req.params.id,
  });
});

app.get("/makeABlog/:blog_id", (req, res) => {
  let blog_id = req.params.blog_id;
  let user = Blog.findById({ blog_id });
  return res.render("makeABlog", { blog_id: blog_id, id: user.author });
});

app.post(
  "/blog_form/:id",
  restrictToLoginUser,
  upload.single("cover_image"),
  async (req, res) => {
    const { title, categories } = req.body;
    const cover_image = req.file ? req.file.path : null;

    if (!title || !cover_image || !categories) {
      return res.redirect("/signup?msg=Details are required");
    }

    try {
      let blog = await Blog.create({
        blog_title: title,
        cover_image,
        category: categories,
        author: req.params.id,
      });

      return res.redirect(`/makeABlog/${blog._id}`);
    } catch (error) {
      console.error(`Error in /blog_form endpoint: ${error.message}`);
      return res.status(500).json({ msg: "Internal server error" });
    }
  }
);

app.get("/profile/:id", getUserId, async (req, res) => {
  let p_id = req.params.id;

  if (!mongoose.Types.ObjectId.isValid(p_id)) {
    return res.status(400).json({ msg: "Invalid user ID" });
  }

  try {
    let user = await User.findById(p_id);
    let auser = await User.find({});

    if (!user) {
      return res.status(404).render("profile", {
        user: "user not found",
      });
    }

    return res.render("profile", {
      user: user,
      auser: auser,
      id: req.user.id,
    });
  } catch (error) {
    console.error(`Error in /profile/:id: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.get("/blogs/:id", getUserId, async (req, res) => {
  let id = req.params.id;
  let blog = await Blog.findById(id);
  let user = await User.find({});
  return res.render("viewblog", {
    blog: blog,
    user: user,
    id: req.user.id,
  });
});

app.get("/EditProfile/:id", async (req, res) => {
  let id = req.params.id;
  let user = await User.findById(id);
  if (!user) {
    return res.status(404).render("editAProfile", {
      user: "User not found",
    });
  }
  return res.render("editAProfile", {
    user: user,
    id: id,
  });
});

app.post(
  "/EditProfile/:id",
  restrictToLoginUser,
  upload.single("profile_image"),
  async (req, res) => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        return res.status(404).json({ msg: "User not found" });
      }

      user.username = req.body.username || user.username;
      user.email = req.body.email || user.email;
      user.writersNote = req.body.writersNote || user.writersNote;
      if (req.file) {
        user.profile_image = req.file.path;
      }
      await user.save();
      return res.redirect(`/profile/${req.params.id}`);
    } catch (error) {
      console.error(`Error in /profile/:id endpoint: ${error.message}`);
      return res.status(500).json({ msg: "Internal server error" });
    }
  }
);

app.post("/makeABlog/:id", restrictToLoginUser, getUserId, async (req, res) => {
  const id = req.params.id;
  const innerHtml = req.body.inner_html;

  try {
    // Find the blog by id
    const blog = await Blog.findById(id);
    if (!blog) {
      return res.status(404).json({ msg: "Blog not found" });
    }

    // Update the blog with inner_html
    blog.inner_html = innerHtml;
    await blog.save();
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ msg: "user not found" });
    }

    // Update the blog with inner_html
    user.numberOfBlogs = user.numberOfBlogs + 1;
    await user.save();

    // Redirect to the updated blog page or wherever appropriate
    return res.redirect(`/blogs/${blog._id}`);
  } catch (error) {
    console.error(`Error in /makeABlog/:id endpoint: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.get("/blogs", getUserId, async (req, res) => {
  try {
    let blogs = await Blog.find({}).exec();
    let users = await User.find({}).exec();
    const categories = await Blog.distinct("category");

    if (!blogs || blogs.length === 0) {
      return res.render("blog", {
        msg: "Blogs not found",
        id: req.user.id,
      });
    } else {
      console.log(blogs);
      return res.render("blog", {
        blog: blogs,
        user: users,
        cats: categories,
        id: req.user.id,
      });
    }
  } catch (error) {
    console.error(`Error fetching blogs: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

// Assuming you have a route to handle liking a blog post
app.post("/blogs/like/:id", getUserId, async (req, res) => {
  const blogId = req.params.id;

  try {
    const blog = await Blog.findById(blogId);
    if (!blog) {
      return res.status(404).json({ msg: "Blog not found" });
    }

    // Increase likes count
    blog.likes++;
    await blog.save();

    return res.redirect("/blogs");
  } catch (error) {
    console.error(`Error liking blog: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});
// POST endpoint for adding a comment to a blog post
app.post("/blog/comment/:id", restrictToLoginUser, async (req, res) => {
  const blogId = req.params.id;
  const { comment_body } = req.body;

  try {
    const blog = await Blog.findById(blogId);
    if (!blog) {
      return res.status(404).json({ msg: "Blog not found" });
    }

    // Add new comment
    const newComment = {
      commenter: req.user.id, // Assuming req.user contains the logged-in user's info
      comment_body: comment_body,
      comment_date: new Date(),
    };

    blog.comments.push(newComment);
    await blog.save();

    return res.redirect(`/blogs/${blogId}`);
  } catch (error) {
    console.error(`Error commenting on blog: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.get("/myblog/:id", async (req, res) => {
  let id = req.params.id;
  try {
    let blogs = await Blog.find({ author: id }).exec();
    if (!blogs || blogs.length === 0) {
      return res.render("myblogs", { id: id });
    }
    return res.render("myblogs", { blog: blogs, id: id });
  } catch (error) {
    console.error(`Error fetching blogs for author ${id}: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.post(
  "/blogs/bookmark/:id",
  restrictToLoginUser,
  getUserId,
  async (req, res) => {
    const blogId = req.params.id;
    const userId = req.user.id;

    try {
      // Find the user by ID
      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ msg: "User not found" });
      }

      // Initialize bookmark array if it doesn't exist
      if (!user.bookmarks) {
        user.bookmarks = [];
      }

      // Check if the blog is already bookmarked
      const isBookmarked = user.bookmarks.includes(blogId.toString());

      if (isBookmarked) {
        // Remove the blog from bookmarks
        user.bookmarks = user.bookmarks.filter(
          (id) => id.toString() !== blogId.toString()
        );
      } else {
        // Add the blog to bookmarks
        user.bookmarks.push(blogId.toString());
      }

      // Save the user
      await user.save();

      // Redirect back to the blog page
      return res.redirect(`/blogs/${blogId}`);
    } catch (error) {
      console.error(`Error in /blogs/bookmark/:id endpoint: ${error.message}`);
      return res.status(500).json({ msg: "Internal server error" });
    }
  }
);

app.post("/profile/addfollow/:id", restrictToLoginUser, async (req, res) => {
  const userId = req.user.id;
  const followId = req.params.id;

  try {
    // Find the current user and the user to follow
    const user = await User.findById(userId);
    const userToFollow = await User.findById(followId);

    if (!user || !userToFollow) {
      return res.status(404).json({ msg: "User not found" });
    }

    // Add the userId to the userToFollow's follow_id list if not already followed
    if (!userToFollow.follow_id.includes(userId)) {
      userToFollow.follow_id.push(userId);
      userToFollow.followers = userToFollow.followers + 1;
      await userToFollow.save();
    }

    res.redirect(`/profile/${followId}`);
  } catch (error) {
    console.error(`Error in /profile/addfollow/:id: ${error.message}`);
    res.status(500).json({ msg: "Internal server error" });
  }
});
app.post("/profile/unfollow/:id", restrictToLoginUser, async (req, res) => {
  const userId = req.user.id;
  const unfollowId = req.params.id;

  try {
    // Find the current user and the user to unfollow
    const user = await User.findById(userId);
    const userToUnfollow = await User.findById(unfollowId);

    if (!user || !userToUnfollow) {
      return res.status(404).json({ msg: "User not found" });
    }

    // Remove the userId from the userToUnfollow's follow_id list if followed
    userToUnfollow.follow_id = userToUnfollow.follow_id.filter(
      (id) => id.toString() !== userId
    );
    userToUnfollow.followers = userToUnfollow.followers - 1;
    await userToUnfollow.save();

    res.redirect(`/profile/${unfollowId}`);
  } catch (error) {
    console.error(`Error in /profile/unfollow/:id: ${error.message}`);
    res.status(500).json({ msg: "Internal server error" });
  }
});
app.get("/Bookmark/:id", async (req, res) => {
  try {
    const userId = req.params.id;

    // Fetch the user by ID and populate the 'bookmarks' array with actual blog objects
    const user = await User.findById(userId).populate("bookmarks");

    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }

    // Render the 'bookmarks' view with user and their bookmarked blogs
    return res.render("bookmarks", {
      user: user,
    });
  } catch (error) {
    console.error(`Error in /Bookmark/:id: ${error.message}`);
    return res.status(500).json({ msg: "Internal server error" });
  }
});

app.get("/search", async (req, res) => {
  const query = req.query.query ? req.query.query.toLowerCase() : "";

  try {
    let blogs = await Blog.find({});
    let users = await User.find({});

    const filteredBlogs = blogs.filter((blog) => {
      const title = blog.blog_title ? blog.blog_title.toLowerCase() : "";
      const category = blog.category ? blog.category.toLowerCase() : "";
      return title.includes(query) || category.includes(query);
    });

    const filteredUsers = users.filter((user) => {
      const username = user.username ? user.username.toLowerCase() : "";
      return username.includes(query);
    });

    res.render("searchresults", { blog: filteredBlogs, user: filteredUsers });
  } catch (error) {
    console.error(error);
    res.status(500).send("Internal Server Error");
  }
});

app.listen(3000, () => {
  console.log("Server started at port 3000");
});
