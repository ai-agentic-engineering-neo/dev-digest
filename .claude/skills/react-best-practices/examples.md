# React Best Practices — Code Examples

Good/bad patterns for each rule in [SKILL.md](SKILL.md).

---

## Derive, Don't Store

```jsx
// BAD: Storing derived state
const [fullName, setFullName] = useState('');
useEffect(() => {
  setFullName(`${firstName} ${lastName}`);
}, [firstName, lastName]);

// GOOD: Compute during render
const fullName = `${firstName} ${lastName}`;
```

```jsx
// BAD: Filtering in useEffect
const [filteredBlogs, setFilteredBlogs] = useState(blogs);
useEffect(() => {
  setFilteredBlogs(blogs.filter(b => b.category === selected));
}, [blogs, selected]);

// GOOD: Compute (memoize only if expensive)
const filteredBlogs = useMemo(
  () => {
    return blogs.filter((blog) => {
      return blog.category === selected;
    });
  },
  [blogs, selected],
);
```

---

## Memoization

```jsx
// BAD: Over-memoizing trivial operations
const greeting = useMemo(() => `Hello, ${name}!`, [name]);
const handleClick = useCallback(() => setOpen(true), []);

// GOOD: Only memoize expensive operations
const sortedBlogs = useMemo(
  () => {
    return [...blogs].sort((first, second) => {
      return new Date(second.date) - new Date(first.date);
    });
  },
  [blogs],
);
```

---

## Render Factories

```jsx
// BAD: Render factory (camelCase, called as function)
const renderBlogCard = (blog) => {
  return <div className="p-4">{blog.title}</div>;
};
return <div>{renderBlogCard(blog)}</div>;

// GOOD: Proper React component (PascalCase, used as JSX)
const BlogCard = ({ blog }) => {
  return <div className="p-4">{blog.title}</div>;
};
return <div><BlogCard blog={blog} /></div>;
```

---

## Inline Creation in JSX

```jsx
// BAD: New array on every render
<CategoryFilter categories={['Tech', 'Startup', 'Lifestyle']} />

// GOOD: Stable reference (module-level constant)
const CATEGORIES = ['Tech', 'Startup', 'Lifestyle'];
<CategoryFilter categories={CATEGORIES} />
```

```jsx
// BAD: Inline style object on every render
<div style={{ padding: '16px', background: '#fff' }}>

// GOOD: Use Tailwind utility classes
<div className="p-4 bg-white">

// OK: Values only known at runtime
<div className="fixed" style={{ top: position.top, left: position.left }}>
```

---

## Fetch High, Pass Down

```jsx
// BAD: Every child fetches page data for itself
const BlogPageView = ({ id }) => (
  <>
    <BlogHeader id={id} /> {/* calls useBlog(id) */}
    <BlogBody id={id} /> {/* calls useBlog(id) again */}
  </>
);

// GOOD: The view fetches once, children receive props
const BlogPageView = ({ id }) => {
  const { data: blog, isPending, isError } = useBlog(id);
  if (isPending) {
    return <Loader />;
  }

  if (isError) {
    return <p>Error loading the blog</p>;
  }

  return (
    <>
      <BlogHeader title={blog.title} />
      <BlogBody content={blog.content} />
      <DeleteBlogButton id={blog.id} />
    </>
  );
};

// GOOD: A component may call the hook for its own action
const DeleteBlogButton = ({ id }) => {
  const deleteBlog = useDeleteBlog();
  return <Button onClick={() => deleteBlog.mutate(id)}>Delete</Button>;
};
```

---

## State Colocation

```jsx
// BAD: State lifted too high — parent re-renders everything
const Home = () => {
  const [searchTerm, setSearchTerm] = useState('');
  return (
    <>
      <SearchBar value={searchTerm} onChange={setSearchTerm} />
      <BlogList /> {/* re-renders on every keystroke */}
      <Newsletter />
    </>
  );
};

// GOOD: State pushed down to where it's used
const Home = () => {
  return (
    <>
      <SearchSection /> {/* owns its own search state */}
      <BlogList />
      <Newsletter />
    </>
  );
};

const SearchSection = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedTerm = useDebounce(searchTerm, 300);
  return <SearchBar value={searchTerm} onChange={setSearchTerm} />;
};
```

---

## Data Fetching in Custom Hooks

```jsx
// BAD: Fetching directly in component
const BlogDetail = ({ id }) => {
  const [blog, setBlog] = useState(null);
  useEffect(() => {
    blogApi.getBlog(id).then(res => setBlog(res.data));
  }, [id]);
  // ...
};

// GOOD: Use a custom hook
const BlogDetail = ({ id }) => {
  const { data, loading, error } = useBlog(id);
  if (loading) {
    return <Loader />;
  }

  if (error) {
    return <p>Error</p>;
  }

  return <BlogContent blog={data.blog} />;
};
```

---

## useEffect Misuse

```jsx
// BAD: useEffect for event handling
const handleSubmit = () => {
  setSubmitted(true);
};
useEffect(() => {
  if (submitted) {
    api.createBlog(formData);
    setSubmitted(false);
  }
}, [submitted]);

// GOOD: Logic in the event handler
const handleSubmit = async () => {
  await api.createBlog(formData);
  toast.success('Blog created!');
  navigate('/admin/blogs');
};
```

---

## Explicit Returns

```tsx
// BAD: Implicit return and an if without braces
const getOpenPulls = (pulls) => pulls.filter((pull) => pull.status === "open");
if (isPending) return <Loader />;

// GOOD: Braces and a return
const getOpenPulls = (pulls) => {
  return pulls.filter((pull) => {
    return pull.status === "open";
  });
};

if (isPending) {
  return <Loader />;
}

// OK: A handler that only triggers an action returns nothing
<Button onClick={() => setOpen(true)} />
```

---

## Early Returns for States

```jsx
// BAD: Nested ternaries
return loading ? <Loader /> : error ? <Error /> : data ? <Content data={data} /> : <Empty />;

// GOOD: Early returns
if (loading) {
  return <Loader />;
}

if (error) {
  return <p className="text-red-500">Something went wrong</p>;
}

if (!data?.blogs?.length) {
  return <p>No blogs yet</p>;
}

return <BlogGrid blogs={data.blogs} />;
```

---

## Error Boundaries

```tsx
// GOOD: app/blogs/error.tsx — Next.js wraps the route in an error boundary
"use client";

export default function BlogsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="p-8 text-center">
      <p>Something went wrong</p>
      <button onClick={reset}>Try again</button>
    </div>
  );
}
```

```tsx
// GOOD: One part of a page may fail without taking down the rest
const pathname = usePathname();

<ErrorBoundary resetKeys={[pathname]} FallbackComponent={CommentsError}>
  <Comments />
</ErrorBoundary>
```

---

## Key Prop Patterns

```jsx
// BAD: Index as key — causes state bugs when list changes
{blogs.map((blog, index) => <BlogCard key={index} blog={blog} />)}

// GOOD: Stable unique ID as key
{blogs.map((blog) => {
  return <BlogCard key={blog._id} blog={blog} />;
})}

// BAD: Random key — forces full remount every render
{blogs.map((blog) => <BlogCard key={Math.random()} blog={blog} />)}

// GOOD: Key on Fragment when mapping fragments
{items.map((item) => {
  return (
    <React.Fragment key={item.id}>
      <dt>{item.label}</dt>
      <dd>{item.value}</dd>
    </React.Fragment>
  );
})}
```

---

## Conditional Rendering Gotcha

```jsx
// BAD: Renders literal "0" when count is 0
{count && <Badge>{count}</Badge>}

// GOOD: Explicit comparison
{count > 0 && <Badge>{count}</Badge>}

// GOOD: Ternary for clarity
{count ? <Badge>{count}</Badge> : null}
```

---

## Accessibility

```jsx
// BAD: Icon button without label — invisible to screen readers
<button onClick={onDelete}><TrashIcon /></button>

// GOOD: Accessible icon button
<button onClick={onDelete} aria-label="Delete blog post"><TrashIcon /></button>

// BAD: Error not associated with field
<input type="email" />
{error && <span className="text-red-500">{error}</span>}

// GOOD: Error linked to field
<input type="email" aria-invalid={!!error} aria-describedby="email-error" />
{error && <span id="email-error" className="text-red-500">{error}</span>}

// GOOD: Live region for dynamic updates
<div aria-live="polite">{searchResults.length} results found</div>
```

---

## React 19: ref as Prop

```jsx
// OLD (React 18): forwardRef boilerplate
const Input = forwardRef((props, ref) => (
  <input ref={ref} {...props} />
));

// NEW (React 19): ref as a regular prop
const Input = ({ ref, ...props }) => {
  return <input ref={ref} {...props} />;
};
```
