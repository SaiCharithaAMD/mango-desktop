package backend

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// GetSchemaFields samples sampleSize documents from a collection and returns
// sorted top-level field names (excluding internal __ fields).
func GetSchemaFields(db *mongo.Database, collection string, sampleSize int) ([]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	col := db.Collection(collection)
	opts := options.Find().SetLimit(int64(sampleSize))
	cursor, err := col.Find(ctx, bson.D{}, opts)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)

	fieldSet := map[string]bool{}
	for cursor.Next(ctx) {
		var doc bson.M
		if err := cursor.Decode(&doc); err != nil {
			continue
		}
		for k := range doc {
			if !strings.HasPrefix(k, "__") {
				fieldSet[k] = true
			}
		}
	}

	fields := make([]string, 0, len(fieldSet))
	for f := range fieldSet {
		fields = append(fields, f)
	}
	sort.Strings(fields)
	return fields, nil
}

// BuildSchemaContext builds a schema context string for the LLM system prompt.
// It samples documents from each collection and extracts field names.
func BuildSchemaContext(db *mongo.Database, collections []string) string {
	var sb strings.Builder
	sb.WriteString("Collection schemas (field names per collection):\n")

	for _, col := range collections {
		fields, err := GetSchemaFields(db, col, 20)
		if err != nil || len(fields) == 0 {
			sb.WriteString(fmt.Sprintf("  %s: (unable to read schema)\n", col))
			continue
		}
		// Cap at 40 fields in the prompt to avoid token bloat
		shown := fields
		if len(shown) > 40 {
			shown = shown[:40]
		}
		sb.WriteString(fmt.Sprintf("  %s: [%s]\n", col, strings.Join(shown, ", ")))
	}

	return sb.String()
}

// ExplainDataGap is called when all queries return 0 results.
// It generically reports what data IS available in the database.
func ExplainDataGap(db *mongo.Database, question string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	cols, err := db.ListCollectionNames(ctx, bson.D{})
	if err != nil {
		return "Unable to explore database for suggestions."
	}

	var parts []string
	for _, colName := range cols {
		if len(parts) >= 5 {
			break
		}
		col := db.Collection(colName)
		count, err := col.CountDocuments(ctx, bson.D{})
		if err != nil || count == 0 {
			continue
		}

		// Get a sample document to extract field names
		var doc bson.M
		opts := options.FindOne()
		if err := col.FindOne(ctx, bson.D{}, opts).Decode(&doc); err != nil {
			continue
		}

		var fieldNames []string
		for k := range doc {
			if !strings.HasPrefix(k, "_") {
				fieldNames = append(fieldNames, k)
			}
		}
		sort.Strings(fieldNames)
		if len(fieldNames) > 8 {
			fieldNames = fieldNames[:8]
		}

		parts = append(parts, fmt.Sprintf("- `%s`: %s documents, fields: %s",
			colName, formatCount(count), strings.Join(fieldNames, ", ")))
	}

	if len(parts) == 0 {
		return "No data found in any collection. The database may be empty."
	}

	return fmt.Sprintf(
		"The exact combination you asked about was not found. Here is what IS available:\n\n%s\n\nTry asking about one of these collections instead.",
		strings.Join(parts, "\n"),
	)
}

func formatCount(n int64) string {
	if n >= 1_000_000 {
		return fmt.Sprintf("%.1fM", float64(n)/1_000_000)
	}
	if n >= 1_000 {
		return fmt.Sprintf("%.1fK", float64(n)/1_000)
	}
	return fmt.Sprintf("%d", n)
}
